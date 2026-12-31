"""Projeção de fluxo de caixa.

Separa, mês a mês, o que já é conhecido (recorrências e parcelas futuras já
materializadas, faturas de cartão em aberto) do que é só estatística
(mediana dos últimos 6 meses por categoria sem essa cobertura) — para o
gráfico desenhar uma linha sólida (comprometido) e uma faixa de incerteza
(realista = comprometido + estimado) em vez de fingir uma certeza que não
existe.

Mediana, não média: um seguro anual pago uma vez só distorceria a média para
sempre, inflando a projeção justamente onde ela mais precisa acertar. Com
mediana, um gasto isolado em 1 de 6 meses puxa a estimativa para perto de
zero — que é o comportamento certo para algo que não se repete.
"""
import uuid
from datetime import datetime, timedelta
from decimal import Decimal
from statistics import median
from typing import Optional

from dateutil.relativedelta import relativedelta
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.shared import clock
from src.cards import ledger
from src.cards.models import CardInvoice, CreditCard
from src.finance import service as finance_service
from src.finance.account_models import BankAccount
from src.shared.holder_filter import holder_condition, holder_matches

_ZERO = Decimal("0")
_BASELINE_MONTHS = 6


def _month_key(dt: datetime) -> str:
    return f"{dt.year:04d}-{dt.month:02d}"


def _month_start(dt: datetime) -> datetime:
    return dt.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


async def _draft_invoices_by_month(
    user_id: uuid.UUID, db: AsyncSession, *, holder: Optional[str], card_ids: Optional[set]
) -> dict[tuple[uuid.UUID, str], Decimal]:
    """(cartão, mês) -> total de faturas importadas que ainda esperam a
    revisão. As confirmadas já viraram lançamentos."""
    query = select(CardInvoice.card_id, CardInvoice.due_date, CardInvoice.total_amount).where(
        CardInvoice.user_id == user_id,
        CardInvoice.status.in_(("processing", "review")),
        CardInvoice.total_amount.isnot(None),
        CardInvoice.due_date.isnot(None),
    )
    if card_ids is not None:
        query = query.where(CardInvoice.card_id.in_(card_ids))
    elif holder:
        # Sem isto, a projeção de uma pessoa somava a fatura do cartão da outra.
        query = query.join(CreditCard, CreditCard.id == CardInvoice.card_id).where(
            holder_matches(CreditCard.holder, holder))
    out: dict[tuple[uuid.UUID, str], Decimal] = {}
    for card_id, due_date, total in (await db.execute(query)).all():
        key = (card_id, f"{due_date.year:04d}-{due_date.month:02d}")
        out[key] = out.get(key, _ZERO) + total
    return out


async def get_forecast(
    user_id: uuid.UUID,
    db: AsyncSession,
    *,
    months: int = 6,
    account_id: Optional[uuid.UUID] = None,
    holder: Optional[str] = None,
) -> dict:
    now = clock.now()
    this_month_start = _month_start(now)
    baseline_start = this_month_start - relativedelta(months=_BASELINE_MONTHS)
    horizon_end = this_month_start + relativedelta(months=months) - timedelta(microseconds=1)

    listing = await finance_service.list_transactions(
        user_id, db,
        date_from=baseline_start, date_to=horizon_end,
        account_id=account_id, holder=holder, per_page=100_000,
    )
    items = listing["items"]

    # Saldo de partida: da conta escolhida, das contas do titular escolhido,
    # ou o total das contas somadas no consolidado (mesma regra de
    # include_in_total do cartão de saldos).
    balances = await finance_service._account_balances(user_id, db)
    if account_id:
        current_balance = balances.get(account_id, _ZERO)
    else:
        accounts_query = select(BankAccount.id).where(
            BankAccount.user_id == user_id,
            BankAccount.is_active.is_(True),
            BankAccount.include_in_total.is_(True),
        )
        if holder:
            accounts_query = accounts_query.where(holder_condition(holder))
        accounts_result = await db.execute(accounts_query)
        included_ids = {row[0] for row in accounts_result.all()}
        current_balance = sum((balances.get(aid, _ZERO) for aid in included_ids), _ZERO)

    baseline_months = [
        _month_key(this_month_start - relativedelta(months=i))
        for i in range(1, _BASELINE_MONTHS + 1)
    ]

    # Uma conta sozinha não "tem" compras de cartão, mas paga faturas: entram
    # as dos cartões que ela costuma pagar.
    card_ids: Optional[set] = None
    if account_id:
        card_ids = set((await db.execute(select(CreditCard.id).where(
            CreditCard.user_id == user_id, CreditCard.payment_account_id == account_id))).scalars().all())

    # (tipo, categoria) -> {mês: valor} — só passado real, para a mediana.
    history: dict[tuple[str, str], dict[str, Decimal]] = {}
    # mês -> {"income": X, "expense": Y} — ainda não pago/recebido: recorrência
    # expandida, parcela já materializada, compra no cartão, conta em atraso.
    committed_by_month: dict[str, dict[str, Decimal]] = {}
    # (mês, tipo, categoria) -> tudo que já se sabe do mês, pago ou não. A
    # estimativa só completa a diferença até o valor típico: com o salário do
    # mês já recebido, projetar "mais um salário" inflava o saldo.
    known: dict[tuple[str, str, str], Decimal] = {}
    # (cartão, mês) -> compras já lançadas, para não somar por cima delas o
    # total do PDF que espera revisão.
    card_known: dict[tuple[uuid.UUID, str], Decimal] = {}
    this_month = _month_key(this_month_start)

    for item in items:
        if item["transaction_type"] == "transfer":
            continue
        month = _month_key(item["due_date"])
        category_key = str(item["category_id"] or "none")
        amount = Decimal(str(item["amount_brl"]))
        kind = item["transaction_type"]

        if month < this_month:
            bucket = history.setdefault((kind, category_key), {})
            bucket[month] = bucket.get(month, _ZERO) + amount
        else:
            known[(month, kind, category_key)] = known.get((month, kind, category_key), _ZERO) + amount
            if item["credit_card_id"]:
                key = (item["credit_card_id"], month)
                card_known[key] = card_known.get(key, _ZERO) + amount
        if item["is_paid"] and (month <= this_month):
            continue  # já está no saldo de partida
        # Em atraso continua devendo: pesa no primeiro mês da projeção.
        bucket = committed_by_month.setdefault(max(month, this_month), {"income": _ZERO, "expense": _ZERO})
        bucket[kind] += amount

    def commit_expense(month: str, amount: Decimal) -> None:
        bucket = committed_by_month.setdefault(max(month, this_month), {"income": _ZERO, "expense": _ZERO})
        bucket["expense"] = max(_ZERO, bucket["expense"] + amount)

    drafts = await _draft_invoices_by_month(user_id, db, holder=holder, card_ids=card_ids)
    if account_id:
        for bill in await ledger.invoices_to_pay_from(account_id, user_id, db, until=horizon_end.date()):
            commit_expense(bill["month"], bill["remaining"])
            card_known[(bill["card_id"], bill["month"])] = bill["remaining"]
    else:
        for (_, month), amount in (await ledger.partial_payments_by_month(user_id, db, holder=holder)).items():
            commit_expense(month, -amount)
    for (card_id, month), total in drafts.items():
        commit_expense(month, max(_ZERO, total - card_known.get((card_id, month), _ZERO)))

    months_list = [this_month_start + relativedelta(months=i) for i in range(months)]
    result_months: list[dict] = []
    cumulative_committed = _ZERO
    cumulative_realistic = _ZERO
    negative_from: Optional[str] = None

    for dt in months_list:
        m = _month_key(dt)
        committed = committed_by_month.get(m, {"income": _ZERO, "expense": _ZERO})
        committed_income = committed["income"]
        committed_expense = committed["expense"]

        estimated_income = _ZERO
        estimated_expense = _ZERO
        for (txn_type, category_key), monthly in history.items():
            values = [monthly.get(bm, _ZERO) for bm in baseline_months]
            typical = (median(values) if values else _ZERO) - known.get((m, txn_type, category_key), _ZERO)
            if typical <= _ZERO:
                continue
            if txn_type == "income":
                estimated_income += typical
            else:
                estimated_expense += typical

        cumulative_committed += committed_income - committed_expense
        cumulative_realistic += (committed_income + estimated_income) - (committed_expense + estimated_expense)

        if negative_from is None and current_balance + cumulative_realistic < 0:
            negative_from = m

        result_months.append({
            "month": m,
            "committed_income": committed_income,
            "committed_expense": committed_expense,
            "estimated_income": estimated_income,
            "estimated_expense": estimated_expense,
            "balance_committed": current_balance + cumulative_committed,
            "balance_realistic": current_balance + cumulative_realistic,
        })

    return {
        "current_balance": current_balance,
        "months": result_months,
        "negative_from": negative_from,
    }
