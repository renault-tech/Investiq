"""Portfolio business logic — fetch positions, enrich with live prices, calculate summaries."""
import asyncio
import hashlib
import logging
import re
import unicodedata
import uuid
from datetime import date, timedelta
from decimal import Decimal
from typing import Optional

from sqlalchemy import select, update, delete as sa_delete, func as sa_func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.shared import clock
from src.portfolio.models import (
    FIXED_VALUE_CLASSES, Portfolio, PortfolioPosition, Asset, InvestmentTransaction,
    PortfolioSnapshot, FxRate, position_class,
)
from src.portfolio.calculations import (
    calculate_position_pnl,
    calculate_market_value,
    calculate_position_weight,
    calculate_portfolio_summary,
    calculate_rebalance_suggestion,
    calculate_weighted_average_cost,
    calculate_transaction_total,
    calculate_yield_on_cost,
)
from src.market_data.factory import get_provider, get_cache
from src.market_data.base import default_currency_for_ticker
from src.portfolio.splits import Trade, adjusted_trades
from src.market_data.bcb import get_cdi_daily_rates
from src.shared.decimal_utils import multiply, pct_change, round_financial
from src.shared.exceptions import NotFoundError, ForbiddenError, ConflictError, ValidationError
from src.shared.fx import get_fx_rates_to_brl as _get_fx_rates_to_brl
from src.market_data.quotes import get_quotes_resilient

logger = logging.getLogger(__name__)

_ZERO = Decimal("0")
_ONE = Decimal("1")
# Folga do fator de um desdobramento (3 ações viram 10: 3,333…).
_ROUNDING = Decimal("0.000001")


async def get_user_portfolios(user_id: uuid.UUID, db: AsyncSession) -> list[Portfolio]:
    """Return all portfolios for a user."""
    result = await db.execute(
        select(Portfolio)
        .where(Portfolio.user_id == user_id)
        .order_by(Portfolio.is_default.desc(), Portfolio.created_at)
    )
    return list(result.scalars().all())


async def create_portfolio(
    user_id: uuid.UUID,
    name: str,
    description: Optional[str],
    currency: str,
    db: AsyncSession,
    holder: Optional[str] = None,
) -> Portfolio:
    """Create a new portfolio. First portfolio is automatically set as default."""
    existing = await get_user_portfolios(user_id, db)
    portfolio = Portfolio(
        user_id=user_id,
        name=name,
        description=description,
        currency=currency,
        holder=holder,
        is_default=len(existing) == 0,
    )
    db.add(portfolio)
    await db.commit()
    await db.refresh(portfolio)
    return portfolio


async def update_portfolio(
    portfolio_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession,
    fields: dict,
) -> Portfolio:
    """Update a portfolio. `fields` holds only the attributes the caller
    actually sent (router passes `body.model_dump(exclude_unset=True)`), so
    an omitted `holder`/`description` never gets silently wiped to NULL."""
    result = await db.execute(
        select(Portfolio)
        .where(Portfolio.id == portfolio_id)
        .where(Portfolio.user_id == user_id)
    )
    portfolio = result.scalar_one_or_none()
    if not portfolio:
        raise NotFoundError("Portfolio not found")
    for key, value in fields.items():
        setattr(portfolio, key, value)
    await db.commit()
    return portfolio


async def delete_portfolio(
    portfolio_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession,
):
    result = await db.execute(
        select(Portfolio)
        .where(Portfolio.id == portfolio_id)
        .where(Portfolio.user_id == user_id)
    )
    portfolio = result.scalar_one_or_none()
    if not portfolio:
        raise NotFoundError("Portfolio not found")
    await db.delete(portfolio)
    await db.commit()


def _compute_xirr(cash_flows: list[tuple[date, Decimal]]) -> Optional[Decimal]:
    """Retorno anualizado ponderado pelo dinheiro (XIRR) — a taxa que zera o
    valor presente de todos os fluxos de caixa: aportes (negativos, dinheiro
    saindo do seu bolso), vendas e dividendos (positivos, dinheiro voltando),
    e o valor de mercado atual como um saque hipotético final (positivo).

    Complementa o TWR (`_compute_twr_series`): TWR mede a performance dos
    ativos em si, neutralizando quando/quanto você aportou — bom pra comparar
    com CDI/Ibovespa. XIRR mede quanto VOCÊ pessoalmente ganhou, no timing
    real dos seus aportes — dois aportes idênticos em ativos idênticos podem
    render TWR igual e XIRR bem diferente se um aporte chegou na véspera de
    uma alta e o outro não.

    Bisseção sobre uma faixa ampla de taxas anuais plausíveis, não
    Newton-Raphson: o VP(taxa) de um XIRR não tem garantia de ser bem
    comportado quando os fluxos não estão em ordem de sinal simples (ex.:
    venda parcial no meio de uma sequência de compras), então Newton pode
    divergir; bisseção é determinística dentro da faixa escolhida — no pior
    caso não encontra raiz (retorna None), nunca diverge para um valor
    absurdo.
    """
    if len(cash_flows) < 2:
        return None
    flows = sorted(cash_flows, key=lambda f: f[0])
    t0 = flows[0][0]
    amounts = [float(amount) for _, amount in flows]
    days = [(d - t0).days for d, _ in flows]

    # Sem os dois sinais representados não existe taxa que zere o VP —
    # carteira só com aportes (nunca vendida/avaliada) ou só com entradas.
    if not any(a > 0 for a in amounts) or not any(a < 0 for a in amounts):
        return None

    def npv(rate: float) -> float:
        return sum(a / (1.0 + rate) ** (d / 365.0) for a, d in zip(amounts, days))

    low, high = -0.999999, 100.0  # -99,9999% a +10.000% ao ano
    npv_low, npv_high = npv(low), npv(high)
    if npv_low * npv_high > 0:
        # VP não muda de sinal nessa faixa inteira — sem raiz encontrável
        # (cenário degenerado, ex.: um único aporte gigante recente com
        # valorização absurda), preferível a devolver um número inventado.
        return None

    mid = (low + high) / 2
    for _ in range(200):
        mid = (low + high) / 2
        npv_mid = npv(mid)
        if abs(npv_mid) < 1e-6:
            break
        if npv_low * npv_mid < 0:
            high = mid
        else:
            low, npv_low = mid, npv_mid

    return round_financial(Decimal(str(mid * 100)))


async def _get_portfolio_cash_flows(
    portfolio_id: uuid.UUID, db: AsyncSession
) -> list[tuple[date, Decimal]]:
    """Fluxos de caixa de toda a carteira pro XIRR: compra sai (negativo),
    venda e dividendo entram (positivo). Split/bonus não trocam dinheiro de
    mãos — só ajustam quantidade — então não geram fluxo nenhum aqui."""
    result = await db.execute(
        select(InvestmentTransaction)
        .join(PortfolioPosition, PortfolioPosition.id == InvestmentTransaction.position_id)
        .where(PortfolioPosition.portfolio_id == portfolio_id)
    )
    flows: list[tuple[date, Decimal]] = []
    for txn in result.scalars().all():
        txn_date = txn.transaction_date.date() if hasattr(txn.transaction_date, "date") else txn.transaction_date
        if txn.transaction_type == "buy":
            flows.append((txn_date, -txn.total_amount))
        elif txn.transaction_type in ("sell", "dividend"):
            flows.append((txn_date, txn.total_amount))
    return flows


async def _fetch_live_prices(
    tickers: list[str], cache, provider
) -> dict[str, Decimal]:
    """Cotação ao vivo por ticker (cache-first) — mesma fonte que já
    alimenta o valor "atual" de get_portfolio_summary. Compartilhada com
    get_portfolio_performance/get_consolidated_performance para que o ponto
    de "hoje" no gráfico bata com esse mesmo valor ao vivo, em vez de ficar
    preso no fechamento de ontem até o pregão de hoje fechar."""
    quotes = await get_quotes_resilient(tickers, cache, provider)
    live_prices = {ticker: quote.price for ticker, quote in quotes.items()}
    return live_prices


async def get_portfolio_summary(
    portfolio_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession,
    redis=None,
    preferred_provider: str = "yahoo",
    brapi_key: Optional[str] = None,
) -> dict:
    """Build full portfolio summary with live prices and P&L."""
    # Fetch portfolio with positions and assets
    result = await db.execute(
        select(Portfolio)
        .options(
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.asset)
        )
        .where(Portfolio.id == portfolio_id)
    )
    portfolio = result.scalar_one_or_none()
    if portfolio is None:
        raise NotFoundError(f"Portfolio {portfolio_id} not found")
    if portfolio.user_id != user_id:
        raise ForbiddenError("Access denied")

    positions = portfolio.positions
    if not positions:
        return {
            "portfolio_id": portfolio_id,
            "portfolio_name": portfolio.name,
            "total_invested_brl": _ZERO,
            "total_market_value_brl": _ZERO,
            "total_pnl_absolute": _ZERO,
            "total_pnl_percent": _ZERO,
            "xirr_percent": None,
            "positions": [],
            "rebalance_suggestions": [],
            "allocation_by_type": [],
        }

    # Fetch live prices — caixa/reserva não tem cotação de mercado (o "preço"
    # é fixo em 1, a quantidade já É o valor em reais), então nem entra na
    # lista de tickers a buscar: nenhum provider reconheceria esse ticker
    # sintético, e a chamada só desperdiçaria uma requisição fadada a falhar.
    tickers = [p.asset.ticker for p in positions if p.asset.asset_type not in FIXED_VALUE_CLASSES]
    cache = get_cache(redis) if redis else None
    provider = get_provider(preferred_provider, brapi_key)
    live_prices = await _fetch_live_prices(tickers, cache, provider)

    # Build per-position data
    fx_rates = await _get_fx_rates_to_brl({p.asset.currency for p in positions}, db)

    position_data = []
    for pos in positions:
        asset = pos.asset
        ticker = asset.ticker
        current_price = live_prices.get(ticker)
        if current_price is None:
            current_price = asset.last_price or _ZERO

        fx_rate = fx_rates.get(asset.currency, _ONE)
        # current_price is in the asset's native currency; avg_cost/total_invested
        # are already BRL (each transaction converted at its own historical fx_rate),
        # so only the live valuation needs today's rate applied here.
        current_price_native = current_price
        current_price_brl = multiply(current_price, fx_rate)
        market_value = calculate_market_value(pos.quantity, current_price_brl)
        market_value_native = calculate_market_value(pos.quantity, current_price_native)
        pnl_abs, pnl_pct = calculate_position_pnl(pos.quantity, pos.avg_cost, current_price_brl)

        position_data.append({
            "position_id": pos.id,
            "asset_id": pos.asset_id,
            "ticker": ticker,
            "asset_name": asset.name,
            "asset_type": position_class(pos),
            "broker": pos.broker,
            "quantity": pos.quantity,
            "avg_cost": pos.avg_cost,
            "currency": asset.currency,
            "current_price": current_price_brl,
            "current_price_native": current_price_native,
            "market_value_brl": market_value,
            "market_value_native": market_value_native,
            "cost_basis_brl": pos.total_invested,
            "pnl_absolute": pnl_abs,
            "pnl_percent": pnl_pct,
            "target_weight": pos.target_weight,
        })

    # Aggregate portfolio summary
    summary = calculate_portfolio_summary(position_data)
    total_value = summary["total_market_value_brl"]

    # Add weights and rebalance
    for pos_dict in position_data:
        pos_dict["weight"] = calculate_position_weight(
            pos_dict["market_value_brl"], total_value
        )

    rebalance = calculate_rebalance_suggestion(position_data, total_value)
    rebalance_map = {r["asset_id"]: r for r in rebalance}

    # Build PositionSummary list
    position_summaries = []
    for pos_dict in position_data:
        reb = rebalance_map.get(pos_dict["asset_id"])
        position_summaries.append({
            **pos_dict,
            "rebalance_action": reb["action"] if reb else None,
            "rebalance_delta_units": reb["delta_units"] if reb else None,
        })

    # Allocation grouped by asset type
    allocation_totals: dict[str, Decimal] = {}
    for pos_dict in position_data:
        asset_type = pos_dict["asset_type"]
        allocation_totals[asset_type] = (
            allocation_totals.get(asset_type, _ZERO) + pos_dict["market_value_brl"]
        )
    allocation_by_type = [
        {
            "asset_type": asset_type,
            "value": value,
            "weight": value / total_value if total_value > _ZERO else _ZERO,
        }
        for asset_type, value in sorted(
            allocation_totals.items(), key=lambda kv: kv[1], reverse=True
        )
    ]

    cash_flows = await _get_portfolio_cash_flows(portfolio_id, db)
    xirr_percent = _compute_xirr([*cash_flows, (clock.today(), total_value)]) if cash_flows else None

    return {
        "portfolio_id": portfolio_id,
        "portfolio_name": portfolio.name,
        **summary,
        "xirr_percent": xirr_percent,
        "positions": position_summaries,
        "rebalance_suggestions": rebalance,
        "allocation_by_type": allocation_by_type,
    }


_PERIOD_DAYS = {"1m": 30, "3m": 91, "6m": 182, "1y": 365, "2y": 730}
# Provider period strings large enough to cover each requested range
_PERIOD_TO_PROVIDER = {"1m": "3mo", "3m": "6mo", "6m": "1y", "1y": "2y", "2y": "5y", "max": "max"}


def _build_date_grid(start: date, end: date, weekly: bool) -> list[date]:
    step = timedelta(days=7 if weekly else 1)
    grid = []
    current = start
    while current <= end:
        grid.append(current)
        current += step
    if grid and grid[-1] != end:
        grid.append(end)
    return grid


async def get_portfolio_performance(
    portfolio_id: uuid.UUID,
    user_id: uuid.UUID,
    period: str,
    db: AsyncSession,
    redis=None,
    preferred_provider: str = "yahoo",
    brapi_key: Optional[str] = None,
) -> list[dict]:
    """Time series of portfolio value: [{date, total_value, total_invested}].

    Uses daily snapshots where they exist; earlier dates are reconstructed from
    the transaction history priced with cached historical closes. Grid is daily,
    except weekly for period=max to bound provider/CPU cost.
    """
    result = await db.execute(
        select(Portfolio)
        .options(
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.asset),
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.transactions),
        )
        .where(Portfolio.id == portfolio_id)
    )
    portfolio = result.scalar_one_or_none()
    if portfolio is None:
        raise NotFoundError(f"Portfolio {portfolio_id} not found")
    if portfolio.user_id != user_id:
        raise ForbiddenError("Access denied")

    txns = _trades_by_day(portfolio.positions)
    if not txns:
        return []
    txns.sort(key=lambda t: t[0])

    today = clock.today()
    first_txn_date = txns[0][0]
    if period == "max":
        start = first_txn_date
    else:
        days = _PERIOD_DAYS.get(period, 365)
        start = max(today - timedelta(days=days), first_txn_date)

    grid = _build_date_grid(start, today, weekly=(period == "max"))

    # Snapshots available in range, keyed by date
    snap_result = await db.execute(
        select(PortfolioSnapshot)
        .where(PortfolioSnapshot.portfolio_id == portfolio_id)
        .where(PortfolioSnapshot.snapshot_date >= start)
        .order_by(PortfolioSnapshot.snapshot_date)
    )
    snapshots = {s.snapshot_date: s for s in snap_result.scalars().all()}

    # Moeda de cada ticker: um fechamento histórico vem sempre na moeda
    # nativa do ativo, então somar VWO (USD) direto num total em reais
    # subestima a posição pelo câmbio inteiro (~5x). Só os dias reconstruídos
    # tinham esse problema — os dias com snapshot já gravam
    # total_market_value_brl convertido —, o que fazia a série alternar entre
    # duas bases diferentes e desenhar um degrau vertical a cada dia sem
    # snapshot.
    ticker_currency = {pos.asset.ticker: pos.asset.currency for pos in portfolio.positions}
    fixed_value = _fixed_value_tickers(portfolio.positions)

    fx_history: dict[str, list[tuple[date, Decimal]]] = {}
    needed_currencies = {c for c in ticker_currency.values() if c and c != "BRL"}
    if needed_currencies:
        fx_result = await db.execute(
            select(FxRate)
            .where(FxRate.from_currency.in_(needed_currencies), FxRate.to_currency == "BRL")
            .order_by(FxRate.date)
        )
        for row in fx_result.scalars().all():
            fx_history.setdefault(row.from_currency, []).append((row.date, row.rate))

    def rate_at(currency: str, day: date) -> Decimal:
        """Câmbio para BRL vigente no dia — mesma regra do `close_at`.

        Sem cotação até aquela data (a série de câmbio começa depois do
        primeiro aporte), usa a mais antiga conhecida em vez de 1:1: repetir
        a taxa mais próxima erra em alguns por cento, enquanto tratar dólar
        como real erra em centenas.
        """
        if not currency or currency == "BRL":
            return _ONE
        history = fx_history.get(currency)
        if not history:
            return _ONE
        best = None
        for rate_date, rate in history:
            if rate_date <= day:
                best = rate
            else:
                break
        return best if best is not None else history[0][1]

    # Historical closes per ticker (cache-first), only for dates not covered by snapshots
    tickers = sorted({ticker for _, ticker, _ in txns} - fixed_value)
    provider_period = _PERIOD_TO_PROVIDER.get(period, "max")
    cache = get_cache(redis) if redis else None
    provider = get_provider(preferred_provider, brapi_key)

    async def _fetch_closes(ticker: str) -> list[tuple[date, Decimal]]:
        bars = None
        if cache:
            bars = await cache.get_historical(ticker, provider_period, "1d")
        if not bars:
            try:
                bars = await provider.get_historical(ticker, provider_period, "1d")
            except Exception as exc:
                logger.warning("History fetch failed for %s: %s", ticker, exc)
                bars = []
            if cache and bars:
                await cache.set_historical(ticker, bars, provider_period, "1d")
        return sorted(
            ((bar.date.date() if hasattr(bar.date, "date") else bar.date, bar.close) for bar in bars),
            key=lambda item: item[0],
        )

    # Um round-trip por ticker (cache ou provedor) — em série isso é a
    # latência dominante da rota com uma carteira de 10+ ativos; em paralelo
    # vira o tempo do mais lento, não a soma de todos. A cotação ao vivo
    # (mesma fonte de get_portfolio_summary) entra na mesma leva — sem ela,
    # o ponto de "hoje" ficaria preso no fechamento de ontem até o pregão de
    # hoje fechar e o histórico ser atualizado (até 4h de cache).
    closes_list, live_prices = await asyncio.gather(
        asyncio.gather(*(_fetch_closes(t) for t in tickers)),
        _fetch_live_prices(tickers, cache, provider),
    )
    closes: dict[str, list[tuple[date, Decimal]]] = dict(zip(tickers, closes_list))

    def close_at(ticker: str, day: date) -> Optional[Decimal]:
        """Most recent close on or before the given date.

        Para o dia de hoje, prefere a cotação ao vivo (mesma que já aparece
        no valor "atual" da carteira) — assim que ela existir, o gráfico
        mostra o preço real de agora em vez de esperar o fechamento oficial
        do dia. Sem cotação ao vivo hoje (provedor fora do ar), cai no
        mesmo fallback de sempre.

        Sem nenhum fechamento até a data (o histórico do provedor começa
        depois do primeiro aporte), devolve o mais antigo conhecido em vez de
        None: contribuir com zero por não ter preço fazia a carteira inteira
        despencar a zero naquele dia e voltar no dia seguinte — o vale
        vertical que aparecia no gráfico de patrimônio.
        """
        if ticker in fixed_value:
            return _ONE
        if day == today:
            live = live_prices.get(ticker)
            if live is not None:
                return live
        history = closes.get(ticker, [])
        if not history:
            return None
        best = None
        for bar_date, close in history:
            if bar_date <= day:
                best = close
            else:
                break
        return best if best is not None else history[0][1]

    def _reconstruct_at(day: date) -> tuple[Decimal, Decimal]:
        """Valor e total investido no dia, a partir das transações + fechamento
        histórico — usado tanto para os dias sem snapshot quanto para
        substituir um snapshot suspeito (ver _despike_series).

        Espelha _recompute_position_from_transactions por ticker: uma venda
        baixa o custo proporcionalmente à fração vendida, não pelo valor
        recebido. Subtrair o valor da venda misturava preço de venda com
        preço de custo e podia zerar (ou negativar) o investido de uma
        carteira que continuava cheia — e é esse "investido" que o TWR lê
        como aporte/retirada, então o erro virava retorno fantasma.
        """
        qty: dict[str, Decimal] = {}
        invested_by_ticker: dict[str, Decimal] = {}
        for txn_date, ticker, txn in txns:
            if txn_date > day:
                break
            held = qty.get(ticker, _ZERO)
            if txn.transaction_type == "buy":
                qty[ticker] = held + txn.quantity
                invested_by_ticker[ticker] = invested_by_ticker.get(ticker, _ZERO) + txn.total_amount
            else:  # sell
                if held > _ZERO:
                    sold_fraction = min(txn.quantity / held, _ONE)
                    invested_by_ticker[ticker] = invested_by_ticker.get(ticker, _ZERO) * (_ONE - sold_fraction)
                qty[ticker] = held - txn.quantity

        total_value = _ZERO
        for ticker, quantity in qty.items():
            if quantity <= _ZERO:
                continue
            price = close_at(ticker, day)
            if price is not None:
                total_value += quantity * price * rate_at(ticker_currency.get(ticker, "BRL"), day)
        invested = sum(
            (value for ticker, value in invested_by_ticker.items() if qty.get(ticker, _ZERO) > _ZERO),
            _ZERO,
        )
        return total_value, (invested if invested > _ZERO else _ZERO)

    series = []
    for day in grid:
        snap = snapshots.get(day)
        if snap:
            series.append({
                "date": day,
                "total_value": snap.total_value,
                "total_invested": snap.total_invested,
            })
        else:
            total_value, invested = _reconstruct_at(day)
            series.append({"date": day, "total_value": total_value, "total_invested": invested})

    _despike_series(series, _reconstruct_at)
    return series


# Um snapshot é gravado uma vez por dia a partir da cotação "ao vivo" do
# provedor (workers/snapshot_worker.py) e nunca mais revisitado — uma
# cotação ruim isolada num único dia (glitch do provedor, cache corrompido,
# split/provento aplicado com atraso) fica congelada ali pra sempre e
# aparece no gráfico como um pico que sobe e volta ao normal no dia
# seguinte, o que nenhum investimento de verdade faz de um dia pro outro.
# Detecta esse padrão comparando cada ponto com os dois vizinhos: um pulo
# grande de ida E de volta, vizinhos que concordam entre si (então a
# variação "normal" ali era pequena) e nenhum aporte/resgate proporcional
# que explique o pulo (uma compra ou venda grande de verdade move
# total_invested junto) — só nesse caso o ponto é trocado pelo valor
# reconstruído a partir das transações + fechamento histórico, a mesma
# fonte já usada nos dias sem snapshot. Não pega uma sequência de dois ou
# mais dias ruins seguidos (os vizinhos deixam de concordar entre si), mas
# cobre o caso relatado — e o pior cenário de um falso positivo é substituir
# um número por outro igualmente correto, nunca por um pior.
_DESPIKE_JUMP_PCT = Decimal("25")
_DESPIKE_NEIGHBOR_AGREE_PCT = Decimal("8")
_DESPIKE_INVESTED_JUMP_PCT = Decimal("5")


def _despike_series(series: list[dict], reconstruct_at) -> None:
    for i in range(1, len(series) - 1):
        prev, cur, nxt = series[i - 1], series[i], series[i + 1]
        v_prev, v_cur, v_next = prev["total_value"], cur["total_value"], nxt["total_value"]
        if v_prev <= _ZERO or v_cur <= _ZERO:
            continue
        jump_in = abs(pct_change(v_cur, v_prev))
        jump_out = abs(pct_change(v_next, v_cur))
        neighbor_diff = abs(pct_change(v_next, v_prev))
        invested_jump = abs(pct_change(cur["total_invested"], prev["total_invested"]))
        if (
            jump_in > _DESPIKE_JUMP_PCT
            and jump_out > _DESPIKE_JUMP_PCT
            and neighbor_diff < _DESPIKE_NEIGHBOR_AGREE_PCT
            and invested_jump < _DESPIKE_INVESTED_JUMP_PCT
        ):
            corrected_value, _ = reconstruct_at(cur["date"])
            cur["total_value"] = corrected_value


def is_value_jump_suspicious(
    new_value: Decimal, new_invested: Decimal, prev_value: Decimal, prev_invested: Decimal
) -> bool:
    """Mesmo critério de _despike_series, mas olhando só pra trás — usado
    pelo worker de snapshot (workers/snapshot_worker.py) antes de gravar,
    que ainda não tem o dia seguinte pra comparar. Um pulo grande sem
    aporte/resgate proporcional é motivo pra não confiar na cotação "ao
    vivo" daquele dia: melhor não gravar nada e deixar o dia cair no
    fallback de reconstrução (get_portfolio_performance) do que congelar um
    número suspeito no banco pra sempre."""
    if prev_value <= _ZERO:
        return False
    jump = abs(pct_change(new_value, prev_value))
    if jump <= _DESPIKE_JUMP_PCT:
        return False
    invested_jump = abs(pct_change(new_invested, prev_invested))
    return invested_jump < _DESPIKE_INVESTED_JUMP_PCT


def _compute_twr_series(series: list[dict]) -> list[dict]:
    """Cumulative time-weighted return (%) from a portfolio value series.

    `series` is `get_portfolio_performance`'s output: daily/weekly points of
    `{date, total_value, total_invested}`. A naive `(value_t / value_0 - 1)`
    reads a mid-period contribution as performance — deposit R$10.000 in
    July and the line jumps, even though not a single real gain happened.
    Comparing that line against CDI/Ibovespa, which never receive a
    contribution, is comparing two different things.

    Daily-linking TWR fixes this: treat each point-over-point change in
    `total_invested` as an external cash flow that happened right before
    that point's valuation, back it out of the sub-period return, then
    chain the sub-period returns geometrically:

        cash_flow_i = invested_i - invested_{i-1}
        r_i         = (value_i - cash_flow_i) / value_{i-1} - 1
        TWR         = prod(1 + r_i) - 1

    This is the standard practical TWR when you have periodic valuations
    instead of exact intraday cash-flow timestamps (the CFA Institute's own
    "linked modified Dietz" approximation) — accurate as long as no more
    than one contribution lands in the same grid step, which for the daily
    grid this app uses everywhere except period=max is the common case.
    """
    if not series:
        return []

    out: list[dict] = [{"date": series[0]["date"], "twr_pct": _ZERO}]
    cumulative = _ONE
    prev_value = series[0]["total_value"]
    prev_invested = series[0]["total_invested"]

    for point in series[1:]:
        value = point["total_value"]
        invested = point["total_invested"]
        cash_flow = invested - prev_invested
        if prev_value > _ZERO:
            sub_return = (value - cash_flow) / prev_value - _ONE
            # Um sub-período abaixo de -100% é impossível numa carteira sem
            # alavancagem: significaria perder mais do que se tinha. Quando a
            # conta dá isso, o dado é que está inconsistente (cotação faltando
            # no dia, câmbio ausente, custo gravado numa moeda diferente do
            # valor de mercado) — e propagar isso multiplicava o acumulado por
            # um número negativo, invertendo o sinal de toda a série dali em
            # diante e desenhando aqueles picos de -450%/-1350% alternados.
            # Um dia ilegível não é um dia de prejuízo: pula, como já se faz
            # quando não há valor anterior pra medir.
            if sub_return <= -_ONE:
                # Além de não compor o retorno, o dia ilegível também não vira
                # base do próximo: medir o dia seguinte contra uma valorização
                # que já se sabe furada só transfere o erro de lugar (vira um
                # salto positivo simétrico ao buraco). A base segue sendo a
                # última leitura confiável, e o `invested` dela também — assim
                # o aporte que tenha acontecido no meio do vão ainda é
                # descontado quando a série volta a ser legível.
                out.append({"date": point["date"], "twr_pct": round_financial((cumulative - _ONE) * 100)})
                continue
            cumulative *= _ONE + sub_return
        # prev_value <= 0 só acontece com a carteira zerada (sem posição
        # nenhuma) — sem base pra medir retorno, o composto fica parado até
        # a próxima janela com valor de fato.
        out.append({"date": point["date"], "twr_pct": round_financial((cumulative - _ONE) * 100)})
        prev_value = value
        prev_invested = invested

    return out


def _compound_index(rates: list[tuple[date, Decimal]]) -> list[tuple[date, Decimal]]:
    """Turn daily % rates into a cumulative compounded index, sorted by date."""
    cum = _ONE
    index = []
    for day, rate_pct in sorted(rates):
        cum = cum * (_ONE + rate_pct / Decimal("100"))
        index.append((day, cum))
    return index


def _value_at(series: list[tuple[date, Decimal]], day: date) -> Optional[Decimal]:
    """Latest value at or before `day` in a (date, Decimal) series sorted by date."""
    best = None
    for d, v in series:
        if d <= day:
            best = v
        else:
            break
    return best


async def _fetch_index_series(ticker: str, provider_period: str, cache, provider) -> list[tuple[date, Decimal]]:
    """Sorted (date, close) history for an index ticker (^BVSP/^IXIC/^GSPC).
    Same cache-then-provider fallback for every index — a fetch failure here
    degrades to an empty series (the benchmark column shows null) rather than
    breaking the whole comparison."""
    try:
        bars = await cache.get_historical(ticker, provider_period, "1d") if cache else None
        if not bars:
            bars = await provider.get_historical(ticker, provider_period, "1d")
            if cache and bars:
                await cache.set_historical(ticker, bars, provider_period, "1d")
        return sorted(
            ((b.date.date() if hasattr(b.date, "date") else b.date, b.close) for b in bars),
            key=lambda item: item[0],
        )
    except Exception as exc:
        logger.warning("%s history fetch failed: %s", ticker, exc)
        return []


async def _benchmark_from_series(
    series: list[dict],
    period: str,
    redis=None,
    preferred_provider: str = "yahoo",
    brapi_key: Optional[str] = None,
) -> list[dict]:
    """Core of get_portfolio_benchmark, factored out so a consolidated (all
    portfolios) series can be compared against CDI/Ibovespa/Nasdaq/S&P 500
    the exact same way as a single portfolio's — only where `series` comes
    from differs.

    The portfolio leg is TWR (see `_compute_twr_series`), not a naive
    `value_t / value_0` — a contribution made mid-window would otherwise show
    up as a jump in the line, inflating "performance" by the deposit itself.
    CDI/Ibovespa never receive a contribution, so comparing them against a
    contribution-inflated line was comparing two different things.

    CDI (BCB SGS série 12) and each index benchmark (Ibovespa/Nasdaq/S&P 500,
    via the configured market data provider) degrade independently to null
    for dates where their data isn't available — a fetch failure on one
    benchmark never blocks the others or the portfolio leg.
    """
    if not series:
        return []

    twr_series = _compute_twr_series(series)
    start_date = series[0]["date"]
    end_date = series[-1]["date"]

    cdi_rates = await get_cdi_daily_rates(start_date, end_date, redis)
    cdi_index = _compound_index(cdi_rates)
    cdi_base = cdi_index[0][1] if cdi_index else None

    provider_period = _PERIOD_TO_PROVIDER.get(period, "max")
    cache = get_cache(redis) if redis else None
    provider = get_provider(preferred_provider, brapi_key)
    ibov_bars = await _fetch_index_series("^BVSP", provider_period, cache, provider)
    nasdaq_bars = await _fetch_index_series("^IXIC", provider_period, cache, provider)
    sp500_bars = await _fetch_index_series("^GSPC", provider_period, cache, provider)
    ibov_base = ibov_bars[0][1] if ibov_bars else None
    nasdaq_base = nasdaq_bars[0][1] if nasdaq_bars else None
    sp500_base = sp500_bars[0][1] if sp500_bars else None

    result = []
    for point, twr_point in zip(series, twr_series):
        day = point["date"]
        portfolio_pct = twr_point["twr_pct"]

        cdi_val = _value_at(cdi_index, day)
        cdi_pct = round_financial(pct_change(cdi_val, cdi_base)) if cdi_base and cdi_val is not None else None

        ibov_val = _value_at(ibov_bars, day)
        ibov_pct = round_financial(pct_change(ibov_val, ibov_base)) if ibov_base and ibov_val is not None else None

        nasdaq_val = _value_at(nasdaq_bars, day)
        nasdaq_pct = (
            round_financial(pct_change(nasdaq_val, nasdaq_base)) if nasdaq_base and nasdaq_val is not None else None
        )

        sp500_val = _value_at(sp500_bars, day)
        sp500_pct = (
            round_financial(pct_change(sp500_val, sp500_base)) if sp500_base and sp500_val is not None else None
        )

        result.append({
            "date": day,
            "portfolio_pct": portfolio_pct,
            "cdi_pct": cdi_pct,
            "ibov_pct": ibov_pct,
            "nasdaq_pct": nasdaq_pct,
            "sp500_pct": sp500_pct,
        })
    return result


async def get_portfolio_benchmark(
    portfolio_id: uuid.UUID,
    user_id: uuid.UUID,
    period: str,
    db: AsyncSession,
    redis=None,
    preferred_provider: str = "yahoo",
    brapi_key: Optional[str] = None,
) -> list[dict]:
    """Portfolio cumulative % return (time-weighted) vs. CDI, Ibovespa,
    Nasdaq and S&P 500 over the same window — see `_benchmark_from_series`."""
    series = await get_portfolio_performance(
        portfolio_id, user_id, period, db, redis, preferred_provider, brapi_key
    )
    return await _benchmark_from_series(series, period, redis, preferred_provider, brapi_key)


def _fixed_value_tickers(positions) -> set[str]:
    return {p.asset.ticker for p in positions if p.asset.asset_type in FIXED_VALUE_CLASSES}


def _trades_by_day(positions) -> list[tuple[date, str, Trade]]:
    return sorted(
        ((t.transaction_date.date(), pos.asset.ticker, t)
         for pos in positions for t in adjusted_trades(pos.transactions) if t.transaction_type != "cost"),
        key=lambda item: item[0],
    )


def _reconstruct_value_series(
    txns: list[tuple[date, str, Trade]],
    grid: list[date],
    close_at,
    rate_at,
    ticker_currency: dict[str, str],
) -> list[dict]:
    """Valor reconstruído dia a dia a partir de uma lista de transações —
    mesma lógica do trecho de reconstrução em get_portfolio_performance,
    fatorada pra ser somada por carteira em get_consolidated_performance sem
    duplicar a conta (só o carregamento dos dados difere: uma carteira só,
    ou todas)."""
    series = []
    for day in grid:
        qty: dict[str, Decimal] = {}
        invested_by_ticker: dict[str, Decimal] = {}
        for txn_date, ticker, txn in txns:
            if txn_date > day:
                break
            held = qty.get(ticker, _ZERO)
            if txn.transaction_type == "buy":
                qty[ticker] = held + txn.quantity
                invested_by_ticker[ticker] = invested_by_ticker.get(ticker, _ZERO) + txn.total_amount
            else:  # sell
                if held > _ZERO:
                    sold_fraction = min(txn.quantity / held, _ONE)
                    invested_by_ticker[ticker] = invested_by_ticker.get(ticker, _ZERO) * (_ONE - sold_fraction)
                qty[ticker] = held - txn.quantity

        total_value = _ZERO
        for ticker, quantity in qty.items():
            if quantity <= _ZERO:
                continue
            price = close_at(ticker, day)
            if price is not None:
                total_value += quantity * price * rate_at(ticker_currency.get(ticker, "BRL"), day)
        invested = sum(
            (value for ticker, value in invested_by_ticker.items() if qty.get(ticker, _ZERO) > _ZERO),
            _ZERO,
        )
        series.append({
            "date": day,
            "total_value": total_value,
            "total_invested": invested if invested > _ZERO else _ZERO,
        })
    return series


async def get_consolidated_performance(
    user_id: uuid.UUID,
    period: str,
    db: AsyncSession,
    redis=None,
    preferred_provider: str = "yahoo",
    brapi_key: Optional[str] = None,
) -> list[dict]:
    """Time series somando TODAS as carteiras do usuário — mesma forma de
    get_portfolio_performance, mas com o valor de cada carteira reconstruído
    e somado dia a dia, em vez de olhar uma carteira só.

    Sempre reconstrói a partir das transações, nunca lê PortfolioSnapshot: um
    snapshot é por carteira e cada um pode ter sido calculado num momento
    diferente (antes ou depois de uma correção de conta) — misturar um valor
    congelado de uma carteira com a reconstrução ao vivo de outra reintroduz
    exatamente a mistura de bases que já causou o degrau vertical corrigido
    em get_portfolio_performance. Reconstruir tudo com a mesma lógica, sempre,
    evita essa classe de bug por construção em vez de precisar corrigi-la nos
    dados já gravados.
    """
    result = await db.execute(
        select(Portfolio)
        .options(
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.asset),
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.transactions),
        )
        .where(Portfolio.user_id == user_id)
    )
    portfolios = list(result.scalars().all())

    ticker_currency: dict[str, str] = {}
    fixed_value: set[str] = set()
    per_portfolio_txns: list[list[tuple[date, str, Trade]]] = []
    for portfolio in portfolios:
        ticker_currency.update({pos.asset.ticker: pos.asset.currency for pos in portfolio.positions})
        fixed_value |= _fixed_value_tickers(portfolio.positions)
        txns = _trades_by_day(portfolio.positions)
        if txns:
            txns.sort(key=lambda t: t[0])
            per_portfolio_txns.append(txns)

    if not per_portfolio_txns:
        return []

    today = clock.today()
    first_txn_date = min(txns[0][0] for txns in per_portfolio_txns)
    if period == "max":
        start = first_txn_date
    else:
        days = _PERIOD_DAYS.get(period, 365)
        start = max(today - timedelta(days=days), first_txn_date)

    grid = _build_date_grid(start, today, weekly=(period == "max"))

    fx_history: dict[str, list[tuple[date, Decimal]]] = {}
    needed_currencies = {c for c in ticker_currency.values() if c and c != "BRL"}
    if needed_currencies:
        fx_result = await db.execute(
            select(FxRate)
            .where(FxRate.from_currency.in_(needed_currencies), FxRate.to_currency == "BRL")
            .order_by(FxRate.date)
        )
        for row in fx_result.scalars().all():
            fx_history.setdefault(row.from_currency, []).append((row.date, row.rate))

    def rate_at(currency: str, day: date) -> Decimal:
        if not currency or currency == "BRL":
            return _ONE
        history = fx_history.get(currency)
        if not history:
            return _ONE
        best = None
        for rate_date, rate in history:
            if rate_date <= day:
                best = rate
            else:
                break
        return best if best is not None else history[0][1]

    tickers = sorted(ticker_currency.keys() - fixed_value)
    provider_period = _PERIOD_TO_PROVIDER.get(period, "max")
    cache = get_cache(redis) if redis else None
    provider = get_provider(preferred_provider, brapi_key)

    async def _fetch_closes(ticker: str) -> list[tuple[date, Decimal]]:
        bars = None
        if cache:
            bars = await cache.get_historical(ticker, provider_period, "1d")
        if not bars:
            try:
                bars = await provider.get_historical(ticker, provider_period, "1d")
            except Exception as exc:
                logger.warning("History fetch failed for %s: %s", ticker, exc)
                bars = []
            if cache and bars:
                await cache.set_historical(ticker, bars, provider_period, "1d")
        return sorted(
            ((bar.date.date() if hasattr(bar.date, "date") else bar.date, bar.close) for bar in bars),
            key=lambda item: item[0],
        )

    # Mesma lógica de get_portfolio_performance: a cotação ao vivo entra na
    # mesma leva do histórico, pra "hoje" no gráfico bater com o valor "atual"
    # que já aparece em get_consolidated_summary em vez de esperar o
    # fechamento oficial do pregão.
    closes_list, live_prices = await asyncio.gather(
        asyncio.gather(*(_fetch_closes(t) for t in tickers)),
        _fetch_live_prices(tickers, cache, provider),
    )
    closes: dict[str, list[tuple[date, Decimal]]] = dict(zip(tickers, closes_list))

    def close_at(ticker: str, day: date) -> Optional[Decimal]:
        if ticker in fixed_value:
            return _ONE
        if day == today:
            live = live_prices.get(ticker)
            if live is not None:
                return live
        history = closes.get(ticker, [])
        if not history:
            return None
        best = None
        for bar_date, close in history:
            if bar_date <= day:
                best = close
            else:
                break
        return best if best is not None else history[0][1]

    combined = [{"date": day, "total_value": _ZERO, "total_invested": _ZERO} for day in grid]
    for txns in per_portfolio_txns:
        series = _reconstruct_value_series(txns, grid, close_at, rate_at, ticker_currency)
        for combined_point, point in zip(combined, series):
            combined_point["total_value"] += point["total_value"]
            combined_point["total_invested"] += point["total_invested"]

    return combined


async def get_consolidated_benchmark(
    user_id: uuid.UUID,
    period: str,
    db: AsyncSession,
    redis=None,
    preferred_provider: str = "yahoo",
    brapi_key: Optional[str] = None,
) -> list[dict]:
    """Retorno % (TWR) combinando todas as carteiras vs. CDI/Ibovespa/Nasdaq/
    S&P 500 — see `_benchmark_from_series`."""
    series = await get_consolidated_performance(user_id, period, db, redis, preferred_provider, brapi_key)
    return await _benchmark_from_series(series, period, redis, preferred_provider, brapi_key)


async def get_consolidated_summary(
    user_id: uuid.UUID,
    db: AsyncSession,
    redis=None,
    preferred_provider: str = "yahoo",
    brapi_key: Optional[str] = None,
) -> dict:
    """Resumo somando todas as carteiras do usuário — mesmo formato de
    get_portfolio_summary, com cada posição carregando de qual carteira ela
    veio (portfolio_id/portfolio_name) já que o mesmo ticker pode aparecer em
    carteiras diferentes como lotes/custos distintos, nunca somados numa
    posição só."""
    portfolios = await get_user_portfolios(user_id, db)
    if not portfolios:
        return {
            "total_invested_brl": _ZERO,
            "total_market_value_brl": _ZERO,
            "total_pnl_absolute": _ZERO,
            "total_pnl_percent": _ZERO,
            "xirr_percent": None,
            "positions": [],
            "allocation_by_type": [],
            "portfolio_count": 0,
        }

    summaries = await asyncio.gather(*(
        get_portfolio_summary(p.id, user_id, db, redis, preferred_provider, brapi_key)
        for p in portfolios
    ))

    total_value = sum((s["total_market_value_brl"] for s in summaries), _ZERO)
    total_invested = sum((s["total_invested_brl"] for s in summaries), _ZERO)
    total_pnl = sum((s["total_pnl_absolute"] for s in summaries), _ZERO)
    total_pnl_pct = round_financial(total_pnl / total_invested * 100) if total_invested > _ZERO else _ZERO

    positions = []
    for portfolio, summary in zip(portfolios, summaries):
        for pos in summary["positions"]:
            positions.append({
                **pos,
                # Peso relativo ao total combinado, não mais ao total da
                # carteira de origem — senão os pesos de posições de
                # carteiras diferentes não somariam 1 juntos.
                "weight": pos["market_value_brl"] / total_value if total_value > _ZERO else _ZERO,
                # Rebalanceamento foi calculado contra o peso-alvo dentro da
                # carteira de origem — misturado aqui viraria uma sugestão
                # sem sentido (peso-alvo de qual carteira?).
                "rebalance_action": None,
                "rebalance_delta_units": None,
                "portfolio_id": portfolio.id,
                "portfolio_name": portfolio.name,
            })

    allocation_totals: dict[str, Decimal] = {}
    for pos in positions:
        allocation_totals[pos["asset_type"]] = allocation_totals.get(pos["asset_type"], _ZERO) + pos["market_value_brl"]
    allocation_by_type = [
        {
            "asset_type": asset_type,
            "value": value,
            "weight": value / total_value if total_value > _ZERO else _ZERO,
        }
        for asset_type, value in sorted(allocation_totals.items(), key=lambda kv: kv[1], reverse=True)
    ]

    cash_flows: list[tuple[date, Decimal]] = []
    for portfolio in portfolios:
        cash_flows.extend(await _get_portfolio_cash_flows(portfolio.id, db))
    xirr_percent = _compute_xirr([*cash_flows, (clock.today(), total_value)]) if cash_flows else None

    return {
        "total_invested_brl": total_invested,
        "total_market_value_brl": total_value,
        "total_pnl_absolute": total_pnl,
        "total_pnl_percent": total_pnl_pct,
        "xirr_percent": xirr_percent,
        "positions": positions,
        "allocation_by_type": allocation_by_type,
        "portfolio_count": len(portfolios),
    }


async def record_transaction(
    position_id: uuid.UUID,
    user_id: uuid.UUID,
    transaction_type: str,
    quantity: Decimal,
    unit_price: Decimal,
    fees: Decimal,
    fx_rate: Optional[Decimal],
    transaction_date,
    notes: Optional[str],
    db: AsyncSession,
) -> InvestmentTransaction:
    """Record an investment transaction and update position avg cost/quantity.

    `fx_rate` ausente (None) é resolvido pela moeda do ativo, não assumido
    como 1. Assumir 1:1 num ativo cotado em dólar gravava o custo em dólar
    dentro de um campo que o resto do sistema lê como reais: a posição
    aparecia com um lucro fantasma da ordem do próprio câmbio (~5x), e o
    "investido" da série histórica saía incompatível com o valor de mercado.
    """
    # Join through Portfolio to enforce ownership at the DB level
    result = await db.execute(
        select(PortfolioPosition)
        .join(Portfolio, Portfolio.id == PortfolioPosition.portfolio_id)
        .where(PortfolioPosition.id == position_id)
        .where(Portfolio.user_id == user_id)
        .options(selectinload(PortfolioPosition.asset))
    )
    position = result.scalar_one_or_none()
    if position is None:
        raise NotFoundError(f"Position {position_id} not found")

    if fx_rate is None:
        currency = position.asset.currency if position.asset else "BRL"
        day = transaction_date.date()
        if day < clock.today():
            fx_rate = await _historical_fx_rate(currency, day, db)
        if fx_rate is None:
            fx_rate = (await _get_fx_rates_to_brl({currency}, db)).get(currency, _ONE)
    if transaction_type == "sell" and quantity > position.quantity:
        raise ValidationError("A venda é maior que a quantidade que você tem.")

    total_amount = calculate_transaction_total(transaction_type, quantity, unit_price, fees, fx_rate)
    txn = InvestmentTransaction(
        position_id=position_id,
        user_id=user_id,
        transaction_type=transaction_type,
        quantity=quantity,
        unit_price=unit_price,
        fees=fees,
        fx_rate=fx_rate,
        total_amount=total_amount,
        transaction_date=transaction_date,
        notes=notes,
    )
    db.add(txn)
    await db.flush()
    # Refaz a posição do começo: um lançamento com data antiga muda o preço médio
    # de tudo o que veio depois dele.
    siblings = await db.execute(select(InvestmentTransaction).where(InvestmentTransaction.position_id == position_id))
    _recompute_position_from_transactions(position, siblings.scalars().all())
    await db.commit()
    await db.refresh(txn)
    return txn


def _recompute_position_from_transactions(
    position: PortfolioPosition, transactions: list[InvestmentTransaction]
) -> None:
    """Replay every transaction from scratch to derive quantity/avg_cost/
    total_invested — the only correct way to reflect an edit or a delete.
    Weighted average cost isn't reversible after the fact (a sell doesn't
    remember which buy it came from), so "undo just this one transaction"
    would drift from what a full replay produces the moment there's more
    than a single buy in the history.
    """
    quantity = _ZERO
    avg_cost = _ZERO
    total_invested = _ZERO
    for txn in adjusted_trades(transactions):
        if txn.transaction_type == "cost":
            total_invested = total_invested + txn.total_amount
            avg_cost = avg_cost + txn.total_amount / quantity if quantity > _ZERO else avg_cost
        elif txn.transaction_type == "buy":
            unit_price_brl = multiply(txn.unit_price, txn.fx_rate)
            fees_brl = multiply(txn.fees, txn.fx_rate)
            avg_cost = calculate_weighted_average_cost(quantity, avg_cost, txn.quantity, unit_price_brl, fees_brl)
            quantity = quantity + txn.quantity
            total_invested = total_invested + txn.total_amount
        elif txn.transaction_type == "sell":
            new_qty = quantity - txn.quantity
            if new_qty < -_ROUNDING:
                # Sem essa transação (ou com os novos valores), uma venda
                # posterior deixaria de caber na quantidade disponível —
                # truncar em silêncio corromperia avg_cost/quantidade sem
                # avisar; melhor recusar a edição/exclusão.
                raise ConflictError(
                    "Essa alteração deixaria uma venda posterior maior que a posição disponível. "
                    "Edite ou apague as vendas primeiro."
                )
            if quantity > _ZERO:
                sold_fraction = min(txn.quantity / quantity, _ONE)
                total_invested = total_invested * (1 - sold_fraction)
            quantity = max(new_qty, _ZERO)
    position.quantity = quantity
    position.avg_cost = avg_cost
    position.total_invested = total_invested


async def _get_owned_position(position_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> PortfolioPosition:
    result = await db.execute(
        select(PortfolioPosition)
        .join(Portfolio, Portfolio.id == PortfolioPosition.portfolio_id)
        .where(PortfolioPosition.id == position_id)
        .where(Portfolio.user_id == user_id)
        .options(selectinload(PortfolioPosition.asset))
    )
    position = result.scalar_one_or_none()
    if position is None:
        raise NotFoundError(f"Position {position_id} not found")
    return position


async def update_position(
    position_id: uuid.UUID,
    user_id: uuid.UUID,
    broker: Optional[str],
    target_weight: Optional[Decimal],
    db: AsyncSession,
    *,
    broker_set: bool = False,
    target_weight_set: bool = False,
    asset_type: Optional[str] = None,
    asset_type_set: bool = False,
) -> dict:
    """Só broker, peso-alvo e a classe do ativo são editáveis diretamente —
    quantidade e preço médio são sempre derivados das transações, editar ou
    apagar uma transação é o que os muda."""
    position = await _get_owned_position(position_id, user_id, db)
    if broker_set:
        position.broker = broker
    if target_weight_set:
        position.target_weight = target_weight
    if asset_type_set:
        # Vale para todas as posições da pessoa neste ativo: o imposto é apurado
        # por ativo, não por carteira.
        await db.execute(
            update(PortfolioPosition)
            .where(PortfolioPosition.user_id == user_id, PortfolioPosition.asset_id == position.asset_id)
            .values(asset_class=asset_type)
        )
    await db.commit()
    await db.refresh(position, attribute_names=["asset"])
    return {
        "id": position.id,
        "portfolio_id": position.portfolio_id,
        "asset_id": position.asset_id,
        "ticker": position.asset.ticker,
        "broker": position.broker,
        "quantity": position.quantity,
        "avg_cost": position.avg_cost,
        "target_weight": position.target_weight,
        "created_at": position.created_at,
    }


async def delete_position(position_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> None:
    """Apaga a posição e, via cascade, todas as transações dela — não há
    histórico parcial de um ativo que o usuário removeu da carteira."""
    position = await _get_owned_position(position_id, user_id, db)
    await db.delete(position)
    await db.commit()


async def update_transaction(
    transaction_id: uuid.UUID,
    user_id: uuid.UUID,
    updates: dict,
    db: AsyncSession,
) -> InvestmentTransaction:
    result = await db.execute(
        select(InvestmentTransaction).where(
            InvestmentTransaction.id == transaction_id, InvestmentTransaction.user_id == user_id
        )
    )
    txn = result.scalar_one_or_none()
    if txn is None:
        raise NotFoundError(f"Transaction {transaction_id} not found")

    for field, value in updates.items():
        setattr(txn, field, value)
    txn.total_amount = calculate_transaction_total(
        txn.transaction_type, txn.quantity, txn.unit_price, txn.fees, txn.fx_rate
    )

    position = await _get_owned_position(txn.position_id, user_id, db)
    siblings_result = await db.execute(
        select(InvestmentTransaction).where(InvestmentTransaction.position_id == position.id)
    )
    _recompute_position_from_transactions(position, siblings_result.scalars().all())

    await db.commit()
    await db.refresh(txn)
    return txn


async def list_position_transactions(
    position_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession
) -> list[InvestmentTransaction]:
    """Histórico de uma posição, mais recente primeiro — a lista que permite
    escolher qual transação editar ou apagar."""
    await _get_owned_position(position_id, user_id, db)  # 404 if not owned
    result = await db.execute(
        select(InvestmentTransaction)
        .where(InvestmentTransaction.position_id == position_id)
        .order_by(InvestmentTransaction.transaction_date.desc())
    )
    return result.scalars().all()


async def list_user_transactions(
    user_id: uuid.UUID, db: AsyncSession, position_ids: Optional[list[uuid.UUID]] = None
) -> list[InvestmentTransaction]:
    """Todas as transações do usuário (opcionalmente só de algumas posições)
    numa consulta só — o Diário do Trader fazia uma requisição por posição.
    O filtro por user_id já garante a posse, sem precisar carregar cada
    posição antes."""
    query = select(InvestmentTransaction).where(InvestmentTransaction.user_id == user_id)
    if position_ids:
        query = query.where(InvestmentTransaction.position_id.in_(position_ids))
    result = await db.execute(query.order_by(InvestmentTransaction.transaction_date.desc()))
    return result.scalars().all()


async def delete_transaction(transaction_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> None:
    result = await db.execute(
        select(InvestmentTransaction).where(
            InvestmentTransaction.id == transaction_id, InvestmentTransaction.user_id == user_id
        )
    )
    txn = result.scalar_one_or_none()
    if txn is None:
        raise NotFoundError(f"Transaction {transaction_id} not found")

    position = await _get_owned_position(txn.position_id, user_id, db)
    await db.delete(txn)
    await db.flush()

    siblings_result = await db.execute(
        select(InvestmentTransaction).where(InvestmentTransaction.position_id == position.id)
    )
    _recompute_position_from_transactions(position, siblings_result.scalars().all())

    await db.commit()


async def _historical_fx_rate(currency: str, day: date, db: AsyncSession) -> Optional[Decimal]:
    """Câmbio para BRL vigente numa data — a cotação mais recente até ela, ou,
    se a série só começa depois, a mais antiga conhecida."""
    if not currency or currency == "BRL":
        return _ONE
    result = await db.execute(
        select(FxRate)
        .where(FxRate.from_currency == currency, FxRate.to_currency == "BRL", FxRate.date <= day)
        .order_by(FxRate.date.desc())
        .limit(1)
    )
    row = result.scalar_one_or_none()
    if row is not None:
        return row.rate
    result = await db.execute(
        select(FxRate)
        .where(FxRate.from_currency == currency, FxRate.to_currency == "BRL")
        .order_by(FxRate.date)
        .limit(1)
    )
    row = result.scalar_one_or_none()
    return row.rate if row is not None else None


async def audit_portfolio(portfolio_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> dict:
    """Confere de onde vem o valor de cada posição e aponta o que não fecha.

    Existe porque um número errado no total não diz onde nasceu. Cada posição
    é devolvida com a conta aberta (quantidade × preço × câmbio) e, quando o
    custo foi gravado numa base incompatível com a valorização, com o problema
    nomeado — hoje só um caso é detectável com certeza, e é o que mais
    distorce: transação de ativo em moeda estrangeira gravada com câmbio 1,
    que guarda dólar num campo que todo o resto lê como real.
    """
    result = await db.execute(
        select(Portfolio)
        .options(
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.asset),
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.transactions),
        )
        .where(Portfolio.id == portfolio_id)
    )
    portfolio = result.scalar_one_or_none()
    if portfolio is None:
        raise NotFoundError(f"Portfolio {portfolio_id} not found")
    if portfolio.user_id != user_id:
        raise ForbiddenError("Access denied")

    currencies = {p.asset.currency for p in portfolio.positions if p.asset}
    fx_rates = await _get_fx_rates_to_brl(currencies, db)

    positions_out = []
    issues_total = 0
    for pos in portfolio.positions:
        asset = pos.asset
        currency = asset.currency if asset else "BRL"
        fx_rate = fx_rates.get(currency, _ONE)
        price_native = asset.last_price or _ZERO if asset else _ZERO
        market_value_brl = round_financial(pos.quantity * price_native * fx_rate)

        issues = []
        if currency != "BRL":
            unconverted = [
                txn for txn in pos.transactions
                if txn.transaction_type in ("buy", "sell") and txn.fx_rate == _ONE
            ]
            if unconverted:
                issues.append({
                    "code": "fx_rate_missing",
                    "message": (
                        f"{len(unconverted)} transação(ões) de um ativo em {currency} "
                        f"gravada(s) com câmbio 1, ou seja, o custo ficou em {currency} "
                        "num campo lido como reais — o lucro exibido fica inflado pelo câmbio."
                    ),
                    "transaction_count": len(unconverted),
                })
        issues_total += len(issues)

        positions_out.append({
            "position_id": pos.id,
            "ticker": asset.ticker if asset else "—",
            "currency": currency,
            "quantity": pos.quantity,
            "price_native": price_native,
            "fx_rate": fx_rate,
            "market_value_brl": market_value_brl,
            "cost_basis_brl": pos.total_invested,
            "issues": issues,
        })

    positions_out.sort(key=lambda p: p["market_value_brl"], reverse=True)
    return {
        "portfolio_id": portfolio_id,
        "total_market_value_brl": round_financial(
            sum((p["market_value_brl"] for p in positions_out), _ZERO)
        ),
        "total_cost_basis_brl": round_financial(
            sum((p["cost_basis_brl"] for p in positions_out), _ZERO)
        ),
        "issue_count": issues_total,
        "positions": positions_out,
    }


async def repair_portfolio_fx(portfolio_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> dict:
    """Regrava com o câmbio histórico as transações de ativo estrangeiro que
    ficaram com câmbio 1, recalcula as posições afetadas, e limpa os
    snapshots diários da carteira.

    Corrigir o código que gravava 1 não conserta o que já está no banco — e
    reeditar transação por transação na mão não é viável. Só mexe em quem tem
    câmbio exatamente 1 num ativo não-BRL (o rastro do bug); um câmbio 1
    digitado de propósito nesse cenário seria, de qualquer forma, errado.

    Os snapshots são apagados mesmo quando nenhuma transação precisa de
    câmbio corrigido: `portfolio_snapshots` grava `total_value` uma vez por
    dia e nunca revisita o passado, então um dia em que a quantidade de uma
    posição esteve errada (ex.: o bug de separador de milhar já corrigido em
    outra versão) deixa aquele dia inflado para sempre no gráfico, mesmo
    depois da transação em si já estar certa — get_portfolio_performance
    confia no snapshot salvo antes de tentar recalcular. Apagando, os dias
    voltam a ser reconstruídos a partir das transações (já corretas) na
    próxima leitura, e o worker diário recria os snapshots dali em diante.
    """
    result = await db.execute(
        select(Portfolio)
        .options(
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.asset),
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.transactions),
        )
        .where(Portfolio.id == portfolio_id)
    )
    portfolio = result.scalar_one_or_none()
    if portfolio is None:
        raise NotFoundError(f"Portfolio {portfolio_id} not found")
    if portfolio.user_id != user_id:
        raise ForbiddenError("Access denied")

    repaired = 0
    positions_touched = 0
    skipped_no_rate = 0
    for pos in portfolio.positions:
        asset = pos.asset
        currency = asset.currency if asset else "BRL"
        if currency == "BRL":
            continue
        changed = False
        for txn in pos.transactions:
            if txn.transaction_type not in ("buy", "sell") or txn.fx_rate != _ONE:
                continue
            rate = await _historical_fx_rate(currency, txn.transaction_date.date(), db)
            if rate is None or rate == _ONE:
                skipped_no_rate += 1
                continue
            txn.fx_rate = rate
            txn.total_amount = calculate_transaction_total(
                txn.transaction_type, txn.quantity, txn.unit_price, txn.fees, rate
            )
            repaired += 1
            changed = True
        if changed:
            _recompute_position_from_transactions(pos, list(pos.transactions))
            positions_touched += 1

    snapshots_result = await db.execute(
        select(sa_func.count(PortfolioSnapshot.id)).where(PortfolioSnapshot.portfolio_id == portfolio_id)
    )
    snapshots_cleared = snapshots_result.scalar() or 0
    if snapshots_cleared:
        await db.execute(
            sa_delete(PortfolioSnapshot).where(PortfolioSnapshot.portfolio_id == portfolio_id)
        )

    if repaired or snapshots_cleared:
        await db.commit()
    return {
        "transactions_repaired": repaired,
        "positions_recalculated": positions_touched,
        "transactions_skipped_no_rate": skipped_no_rate,
        "snapshots_cleared": snapshots_cleared,
    }


def _private_ticker(user_id: uuid.UUID, name: str) -> str:
    """Código de um título ou reserva que só existe para uma pessoa. A tabela de
    ativos é de todos: sem o trecho do usuário, "Reserva" de dois clientes seria
    o mesmo ativo, com o nome que o primeiro escreveu."""
    ascii_name = unicodedata.normalize("NFD", name).encode("ascii", "ignore").decode().upper()
    slug = re.sub(r"[^A-Z0-9]+", "-", ascii_name).strip("-")[:9].strip("-")
    digest = hashlib.sha256(f"{user_id}:{name.lower()}".encode()).hexdigest()[:6].upper()
    return f"CX-{slug}-{digest}" if slug else f"CX-{digest}"


async def add_position(
    portfolio_id: uuid.UUID,
    user_id: uuid.UUID,
    ticker: str,
    broker: Optional[str],
    target_weight: Optional[Decimal],
    db: AsyncSession,
    asset_type: Optional[str] = None,
    name: Optional[str] = None,
) -> dict:
    """Add a new asset position to a portfolio (quantity=0, avg_cost=0)."""
    # 1. Verify ownership
    result = await db.execute(
        select(Portfolio)
        .where(Portfolio.id == portfolio_id)
        .where(Portfolio.user_id == user_id)
    )
    portfolio = result.scalar_one_or_none()
    if portfolio is None:
        raise NotFoundError(f"Portfolio {portfolio_id}")

    # 2. Fetch or create Asset
    fixed_value = asset_type in FIXED_VALUE_CLASSES
    display_name = (name or "").strip() or ticker.strip()
    ticker_upper = _private_ticker(user_id, display_name) if fixed_value else ticker.upper().strip()
    result = await db.execute(select(Asset).where(Asset.ticker == ticker_upper))
    asset = result.scalar_one_or_none()
    if asset is None:
        asset = Asset(
            ticker=ticker_upper,
            name=display_name if fixed_value else ticker_upper,
            asset_type=asset_type or "stock",
            currency="BRL" if fixed_value else default_currency_for_ticker(ticker_upper),
            last_price=_ONE if fixed_value else None,
        )
        db.add(asset)
        await db.flush()

    # 3. Check for duplicate
    result = await db.execute(
        select(PortfolioPosition)
        .where(PortfolioPosition.portfolio_id == portfolio_id)
        .where(PortfolioPosition.asset_id == asset.id)
        .where(PortfolioPosition.broker == broker)
    )
    if result.scalar_one_or_none() is not None:
        raise ConflictError(f"{display_name} já está nesta carteira.")

    # 4. Create position
    position = PortfolioPosition(
        portfolio_id=portfolio_id,
        user_id=user_id,
        asset_id=asset.id,
        broker=broker,
        quantity=Decimal("0"),
        avg_cost=Decimal("0"),
        total_invested=Decimal("0"),
        target_weight=target_weight,
        asset_class=asset_type,
    )
    db.add(position)
    await db.commit()
    await db.refresh(position)
    # Return plain dict — avoids ORM expiry issues with the non-mapped ticker field
    return {
        "id": position.id,
        "portfolio_id": position.portfolio_id,
        "asset_id": position.asset_id,
        "ticker": ticker_upper,
        "broker": position.broker,
        "quantity": position.quantity,
        "avg_cost": position.avg_cost,
        "target_weight": position.target_weight,
        "created_at": position.created_at,
    }


async def get_portfolio_income(
    portfolio_id: uuid.UUID, user_id: uuid.UUID, year: int, db: AsyncSession,
) -> dict:
    """Dividend income for a portfolio: monthly series for `year` + trailing-12m
    yield-on-cost per asset (as of today, independent of `year`)."""
    result = await db.execute(
        select(Portfolio)
        .options(
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.asset),
            selectinload(Portfolio.positions).selectinload(PortfolioPosition.transactions),
        )
        .where(Portfolio.id == portfolio_id)
    )
    portfolio = result.scalar_one_or_none()
    if portfolio is None:
        raise NotFoundError(f"Portfolio {portfolio_id} not found")
    if portfolio.user_id != user_id:
        raise ForbiddenError("Access denied")

    today = clock.today()
    trailing_12m_start = today - timedelta(days=365)

    months = {f"{year}-{m:02d}": _ZERO for m in range(1, 13)}

    total = _ZERO
    by_asset: dict[str, dict] = {}

    for position in portfolio.positions:
        ticker = position.asset.ticker
        dividends_12m = _ZERO
        for txn in position.transactions:
            if txn.transaction_type != "dividend":
                continue
            txn_date = txn.transaction_date.date() if hasattr(txn.transaction_date, "date") else txn.transaction_date
            if txn_date.year == year:
                key = f"{year}-{txn_date.month:02d}"
                months[key] = months[key] + txn.total_amount
                total += txn.total_amount
            if txn_date >= trailing_12m_start:
                dividends_12m += txn.total_amount

        if dividends_12m > _ZERO or position.quantity > _ZERO:
            by_asset[ticker] = {
                "ticker": ticker,
                "total_12m": dividends_12m,
                "yield_on_cost": calculate_yield_on_cost(dividends_12m, position.total_invested),
            }

    monthly_series = [{"month": k, "amount": v} for k, v in sorted(months.items())]
    by_asset_list = sorted(by_asset.values(), key=lambda a: a["total_12m"], reverse=True)

    return {"year": year, "total": total, "monthly_series": monthly_series, "by_asset": by_asset_list}
