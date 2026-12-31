"""Finance business logic — categories (with PT-BR seed), transactions with
soft-delete and virtual recurrence expansion, monthly summary.

Recurrence design (v1): a recurring transaction row is the *template* (first
occurrence). Later occurrences are expanded on read via dateutil.rrule as
virtual items (id "{uuid}:{date}") — nothing is materialized, so there is no
dedup problem. Editing/deleting the template affects the whole series.
"""
import json
import uuid
import logging
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_DOWN
from typing import Optional

from dateutil.relativedelta import relativedelta
from dateutil.rrule import rrulestr
from sqlalchemy import select, or_, and_ as sa_and, case as sa_case, func as sa_func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from sqlalchemy.dialects.postgresql import insert as pg_insert

from src.finance import categorizer
from src.finance.models import FinanceCategory, FinancialTransaction
from src.finance.account_models import BankAccount
from src.finance.budget_models import FinanceBudget
from src.finance.goal_models import FinanceGoal, FinanceGoalContribution
from src.shared import clock
from src.shared.decimal_utils import format_brl
from src.shared.exceptions import NotFoundError, ConflictError, ValidationError
from src.shared.fx import get_fx_rates_to_brl
from src.cards import billing
from src.cards.models import CreditCard
from src.shared.holder_filter import holder_condition, holder_matches

logger = logging.getLogger(__name__)

_ZERO = Decimal("0")
_ONE = Decimal("1")
_CENT = Decimal("0.01")

DEFAULT_CATEGORIES: list[tuple[str, str, str, str]] = [
    # (name, type, color, icon)
    ("Alimentação", "expense", "#D97706", "utensils"),
    ("Mercado", "expense", "#65A30D", "shopping-cart"),
    ("Moradia", "expense", "#2563EB", "home"),
    ("Transporte", "expense", "#0891B2", "car"),
    ("Saúde", "expense", "#DB2777", "heart-pulse"),
    ("Educação", "expense", "#7C3AED", "graduation-cap"),
    ("Lazer", "expense", "#059669", "gamepad-2"),
    ("Compras", "expense", "#E11D48", "shopping-bag"),
    ("Viagem", "expense", "#0D9488", "plane"),
    ("Impostos e taxas", "expense", "#B45309", "landmark"),
    ("Assinaturas", "expense", "#64748B", "repeat"),
    ("Outros", "expense", "#94A3B8", "circle-ellipsis"),
    ("Salário", "income", "#059669", "banknote"),
    ("Rendimentos", "income", "#2563EB", "trending-up"),
    ("Outros", "income", "#94A3B8", "circle-ellipsis"),
]


_NEEDS = {"Mercado", "Moradia", "Transporte", "Saúde", "Educação", "Impostos e taxas"}


def _default_budget_group(name: str, category_type: str) -> Optional[str]:
    if category_type != "expense" or name == "Outros":
        return None
    return "needs" if name in _NEEDS else "wants"


# ---------------------------------------------------------------------------
# Categories
# ---------------------------------------------------------------------------

async def ensure_default_categories(user_id: uuid.UUID, db: AsyncSession) -> None:
    """Seed default PT-BR categories on the user's first access (idempotent)."""
    result = await db.execute(
        select(sa_func.count(FinanceCategory.id)).where(FinanceCategory.user_id == user_id)
    )
    if (result.scalar() or 0) > 0:
        return
    for name, cat_type, color, icon in DEFAULT_CATEGORIES:
        db.add(FinanceCategory(
            user_id=user_id, name=name, category_type=cat_type, color=color, icon=icon,
            budget_group=_default_budget_group(name, cat_type),
        ))
    await db.commit()


async def list_categories(user_id: uuid.UUID, db: AsyncSession) -> list[FinanceCategory]:
    await ensure_default_categories(user_id, db)
    result = await db.execute(
        select(FinanceCategory)
        .where(FinanceCategory.user_id == user_id)
        .order_by(FinanceCategory.category_type, FinanceCategory.name)
    )
    return list(result.scalars().all())


# ---------------------------------------------------------------------------
# Accounts
#
# O saldo nunca é guardado: o módulo de cartões escreve transações por fora
# deste serviço e a importação de extrato grava em lote, então qualquer total
# mantido à mão divergiria com o tempo. Deriva-se sempre, numa query só.
# ---------------------------------------------------------------------------

def _money_moved_at():
    """Quando o dinheiro de um lançamento pago saiu/entrou: no vencimento, ou
    antes, se foi pago adiantado."""
    txn = FinancialTransaction
    return sa_func.least(txn.due_date, sa_func.coalesce(txn.paid_at, txn.due_date))


async def _account_balances(user_id: uuid.UUID, db: AsyncSession) -> dict[uuid.UUID, Decimal]:
    """Saldo derivado de todas as contas do usuário.

    Conta só o que já aconteceu: lançamento PAGO. Uma conta lançada hoje para
    vencer mês que vem não tira dinheiro da conta ainda (antes tirava, porque
    a régua era a data de lançamento). E uma recorrência de mês encerrado, que
    o app inteiro mostra como paga, também entra: sem isso uma conta que
    recebe salário todo mês só enxergava o primeiro."""
    txn = FinancialTransaction
    delta = sa_case(
        (sa_and(txn.bank_account_id == BankAccount.id, txn.transaction_type == "income"), txn.amount_brl),
        (sa_and(txn.bank_account_id == BankAccount.id, txn.transaction_type == "expense"), -txn.amount_brl),
        (sa_and(txn.bank_account_id == BankAccount.id, txn.transaction_type == "transfer"), -txn.amount_brl),
        (sa_and(txn.to_bank_account_id == BankAccount.id, txn.transaction_type == "transfer"), txn.amount_brl),
        else_=_ZERO,
    )
    result = await db.execute(
        select(BankAccount.id, BankAccount.opening_balance + sa_func.coalesce(sa_func.sum(delta), _ZERO))
        .outerjoin(
            txn,
            sa_and(
                or_(txn.bank_account_id == BankAccount.id, txn.to_bank_account_id == BankAccount.id),
                txn.deleted_at.is_(None),
                txn.is_paid.is_(True),
                _money_moved_at() <= clock.end_of_today(),
            ),
        )
        .where(BankAccount.user_id == user_id)
        .group_by(BankAccount.id, BankAccount.opening_balance)
    )
    balances = {row[0]: row[1] for row in result.all()}
    for template, _, _ in await settled_recurrences(user_id, db):
        for account_id, amount in account_effects(template):
            if account_id in balances:
                balances[account_id] += amount
    return balances


def account_effects(txn: FinancialTransaction) -> list[tuple[uuid.UUID, Decimal]]:
    """Efeito de um lançamento em cada conta que ele toca."""
    effects = []
    if txn.bank_account_id:
        effects.append((txn.bank_account_id, txn.amount_brl if txn.transaction_type == "income" else -txn.amount_brl))
    if txn.transaction_type == "transfer" and txn.to_bank_account_id:
        effects.append((txn.to_bank_account_id, txn.amount_brl))
    return effects


async def settled_recurrences(
    user_id: uuid.UUID, db: AsyncSession, *, account_id: Optional[uuid.UUID] = None
) -> list[tuple[FinancialTransaction, datetime, datetime]]:
    """Ocorrências de recorrência em meses já encerrados que ninguém confirmou
    uma a uma: (template, data, vencimento). São as mesmas que `_txn_to_dict`
    mostra como pagas por estimativa."""
    query = select(FinancialTransaction).where(
        FinancialTransaction.user_id == user_id,
        FinancialTransaction.deleted_at.is_(None),
        FinancialTransaction.is_recurring.is_(True),
        FinancialTransaction.recurrence_rule.isnot(None),
        FinancialTransaction.credit_card_id.is_(None),
    )
    if account_id:
        query = query.where(
            or_(FinancialTransaction.bank_account_id == account_id,
                FinancialTransaction.to_bank_account_id == account_id)
        )
    else:
        query = query.where(
            or_(FinancialTransaction.bank_account_id.isnot(None),
                FinancialTransaction.to_bank_account_id.isnot(None))
        )
    templates = list((await db.execute(query)).scalars().all())
    if not templates:
        return []
    skip = await _materialized_dates([t.id for t in templates], user_id, db)
    now = clock.now()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    out = []
    for template in templates:
        offset = template.due_date - template.transaction_date
        last = month_start - timedelta(microseconds=1) - offset
        for occurrence in expand_recurring(template, template.transaction_date, last):
            if occurrence.date() not in skip.get(template.id, ()):
                out.append((template, occurrence, occurrence + offset))
    return out


async def _materialized_dates(
    template_ids: list[uuid.UUID], user_id: uuid.UUID, db: AsyncSession
) -> dict[uuid.UUID, set]:
    """Datas de cada série que já viraram linha própria. Inclui as APAGADAS:
    excluir uma ocorrência é pular aquele mês, e sem isso ela renascia como
    projeção assim que a lista recarregava."""
    if not template_ids:
        return {}
    result = await db.execute(
        select(FinancialTransaction.recurring_parent_id, FinancialTransaction.recurring_occurrence_date).where(
            FinancialTransaction.user_id == user_id,
            FinancialTransaction.recurring_parent_id.in_(template_ids),
        )
    )
    dates: dict[uuid.UUID, set] = {}
    for parent_id, occurrence_date in result.all():
        dates.setdefault(parent_id, set()).add(occurrence_date)
    return dates


def _account_to_dict(account: BankAccount, balance: Decimal) -> dict:
    return {
        "id": account.id,
        "name": account.name,
        "account_type": account.account_type,
        "institution": account.institution,
        "holder": account.holder,
        "opening_balance": account.opening_balance,
        "balance": balance,
        "currency": account.currency,
        "color": account.color,
        "icon": account.icon,
        "include_in_total": account.include_in_total,
        "portfolio_id": account.portfolio_id,
        "is_active": account.is_active,
    }


async def list_accounts(user_id: uuid.UUID, db: AsyncSession, *, include_inactive: bool = False) -> list[dict]:
    query = select(BankAccount).where(BankAccount.user_id == user_id)
    if not include_inactive:
        query = query.where(BankAccount.is_active.is_(True))
    accounts = list((await db.execute(query.order_by(BankAccount.name))).scalars().all())
    balances = await _account_balances(user_id, db)
    return [_account_to_dict(a, balances.get(a.id, a.opening_balance)) for a in accounts]


async def _validate_linked_portfolio(
    portfolio_id: Optional[uuid.UUID], user_id: uuid.UUID, db: AsyncSession
) -> None:
    """Um id vindo do cliente só vira FK se o recurso for do próprio usuário —
    senão dá para apontar a conta para a carteira de outra pessoa."""
    if portfolio_id is None:
        return
    from src.portfolio.models import Portfolio

    owned = await db.execute(
        select(Portfolio.id).where(Portfolio.id == portfolio_id, Portfolio.user_id == user_id)
    )
    if owned.scalar_one_or_none() is None:
        raise NotFoundError("Carteira")


async def create_account(user_id: uuid.UUID, data: dict, db: AsyncSession) -> dict:
    existing = await db.execute(
        select(BankAccount).where(BankAccount.user_id == user_id, BankAccount.name == data["name"])
    )
    if existing.scalar_one_or_none():
        raise ConflictError(f"Já existe uma conta chamada '{data['name']}'")
    await _validate_linked_portfolio(data.get("portfolio_id"), user_id, db)
    account = BankAccount(user_id=user_id, **data)
    db.add(account)
    await db.commit()
    await db.refresh(account)
    return _account_to_dict(account, account.opening_balance)


async def update_account(account_id: uuid.UUID, user_id: uuid.UUID, updates: dict, db: AsyncSession) -> dict:
    account = await _validate_account(account_id, user_id, db)
    await _validate_linked_portfolio(updates.get("portfolio_id"), user_id, db)
    for field, value in updates.items():
        # null explícito limpa titular/instituição/cor; nos demais, é ignorado.
        if value is not None or field in ("holder", "institution", "color", "icon", "portfolio_id"):
            setattr(account, field, value)
    await db.commit()
    await db.refresh(account)
    balances = await _account_balances(user_id, db)
    return _account_to_dict(account, balances.get(account.id, account.opening_balance))


# Movimentos que não são receita nem despesa e só têm um lado: o ajuste de
# saldo. Reusam 'transfer' (que toda agregação já ignora) sem a outra conta.
ADJUSTMENT_SOURCE = "balance_adjustment"


async def adjust_account_balance(
    account_id: uuid.UUID, user_id: uuid.UUID, target: Decimal, db: AsyncSession
) -> dict:
    """Iguala o saldo ao do banco registrando a diferença como ajuste — sem
    inventar uma receita ou despesa que sujaria os relatórios."""
    account = await _validate_account(account_id, user_id, db)
    current = (await _account_balances(user_id, db))[account.id]
    diff = (target - current).quantize(_CENT)
    if diff != _ZERO:
        now = clock.now()
        db.add(FinancialTransaction(
            user_id=user_id, transaction_type="transfer", amount=abs(diff), amount_brl=abs(diff),
            bank_account_id=None if diff > 0 else account.id,
            to_bank_account_id=account.id if diff > 0 else None,
            description="Ajuste de saldo", transaction_date=now, due_date=now,
            is_paid=True, paid_at=now, source=ADJUSTMENT_SOURCE,
        ))
        await db.commit()
    balances = await _account_balances(user_id, db)
    return _account_to_dict(account, balances[account.id])


async def get_account_statement(
    account_id: uuid.UUID, user_id: uuid.UUID, month: str, db: AsyncSession
) -> dict:
    """Extrato do mês com saldo corrido, mais o que ainda está previsto.

    `closing_balance` é o saldo no fim do mês (ou agora, no mês corrente);
    `projected_balance` soma o que falta entrar e sair até o último dia,
    inclusive as faturas de cartão que esta conta costuma pagar."""
    account = await _validate_account(account_id, user_id, db)
    start, end = _month_bounds(month)
    now = clock.now()
    moved_at = _money_moved_at()

    rows = (await db.execute(
        select(FinancialTransaction, moved_at)
        .options(*_txn_relations())
        .where(
            FinancialTransaction.user_id == user_id,
            FinancialTransaction.deleted_at.is_(None),
            FinancialTransaction.is_paid.is_(True),
            or_(FinancialTransaction.bank_account_id == account_id,
                FinancialTransaction.to_bank_account_id == account_id),
            moved_at <= min(end, clock.end_of_today()),
        )
    )).all()
    movements = [(moved, _txn_to_dict(txn), _effect_on(txn, account_id)) for txn, moved in rows]
    for template, occurrence, due in await settled_recurrences(user_id, db, account_id=account_id):
        if due <= end:
            loaded = await _get_transaction(template.id, user_id, db)
            movements.append((
                due, _txn_to_dict(loaded, virtual_date=occurrence, virtual_due_date=due),
                _effect_on(template, account_id),
            ))
    movements.sort(key=lambda m: (m[0], m[1]["id"]))

    balance = account.opening_balance
    opening = balance
    entries, income, expense = [], _ZERO, _ZERO
    for moved, item, effect in movements:
        balance += effect
        if moved < start:
            opening = balance
            continue
        if effect > 0:
            income += effect
        else:
            expense -= effect
        entries.append({**item, "moved_at": moved, "effect": effect, "balance_after": balance})

    pending = []
    if end >= now:
        listing = await list_transactions(
            user_id, db, date_from=min(start, now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)),
            date_to=end, account_id=account_id, per_page=100_000,
        )
        for item in reversed(listing["items"]):
            if not item["is_paid"]:
                incoming = item["transaction_type"] == "income" or item["to_bank_account_id"] == account_id
                pending.append({**item, "effect": item["amount_brl"] if incoming else -item["amount_brl"]})
    from src.cards.ledger import invoices_to_pay_from

    invoices = await invoices_to_pay_from(account_id, user_id, db, until=end.date()) if end >= now else []
    projected = balance + sum((p["effect"] for p in pending), _ZERO) - sum((i["remaining"] for i in invoices), _ZERO)

    history, cursor = [], balance
    # Evolução: saldo no fim de cada um dos últimos 6 meses, até `month`.
    for back in range(6):
        first = start - relativedelta(months=back)
        history.append({"month": f"{first:%Y-%m}", "balance": cursor})
        cursor -= sum((e for moved, _, e in movements if moved >= first and moved < first + relativedelta(months=1)), _ZERO)

    return {
        "account": _account_to_dict(account, (await _account_balances(user_id, db))[account.id]),
        "month": month,
        "opening_balance": opening,
        "closing_balance": balance,
        "income": income,
        "expense": expense,
        "entries": entries[::-1],
        "pending": pending,
        "invoices": invoices,
        "projected_balance": projected,
        "history": history[::-1],
    }


def _effect_on(txn: FinancialTransaction, account_id: uuid.UUID) -> Decimal:
    return sum((amount for acc, amount in account_effects(txn) if acc == account_id), _ZERO)


async def archive_account(account_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> None:
    """Arquiva em vez de apagar — as transações históricas apontam para ela."""
    account = await _validate_account(account_id, user_id, db)
    account.is_active = False
    await db.commit()


async def create_category(
    user_id: uuid.UUID, name: str, category_type: str,
    color: Optional[str], icon: Optional[str], db: AsyncSession,
    budget_group: Optional[str] = None,
) -> FinanceCategory:
    existing = await db.execute(
        select(FinanceCategory).where(
            FinanceCategory.user_id == user_id,
            FinanceCategory.name == name,
            FinanceCategory.category_type == category_type,
        )
    )
    if existing.scalar_one_or_none():
        raise ConflictError(f"Categoria '{name}' já existe")
    category = FinanceCategory(
        user_id=user_id, name=name, category_type=category_type, color=color, icon=icon,
        budget_group=budget_group,
    )
    db.add(category)
    await db.commit()
    await db.refresh(category)
    return category


async def _get_category(category_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> FinanceCategory:
    result = await db.execute(
        select(FinanceCategory).where(
            FinanceCategory.id == category_id, FinanceCategory.user_id == user_id
        )
    )
    category = result.scalar_one_or_none()
    if not category:
        raise NotFoundError("Categoria não encontrada")
    return category


async def update_category(
    category_id: uuid.UUID, user_id: uuid.UUID, updates: dict, db: AsyncSession,
) -> FinanceCategory:
    category = await _get_category(category_id, user_id, db)
    for field, value in updates.items():
        # null explícito tira a categoria da regra 50/30/20; nos demais, ignora.
        if value is not None or field == "budget_group":
            setattr(category, field, value)
    await db.commit()
    await db.refresh(category)
    return category


async def delete_category(category_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> None:
    """Deactivate a category (transactions keep pointing to it)."""
    category = await _get_category(category_id, user_id, db)
    category.is_active = False
    await db.commit()


# ---------------------------------------------------------------------------
# Transactions
# ---------------------------------------------------------------------------

def _parse_tags(raw: Optional[str]) -> list[str]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        return [str(t) for t in data] if isinstance(data, list) else []
    except (ValueError, TypeError):
        return []


def _shown_day(txn: FinancialTransaction, when: datetime, due: datetime) -> datetime:
    """O dia em que o lançamento aparece na lista. Compra no cartão é do dia da
    compra (a fatura vence semanas depois); cada parcela anda um mês. O resto é
    do vencimento. `_shown_day_sql` diz o mesmo para o banco."""
    if txn.credit_card_id is None:
        return due
    return when + relativedelta(months=(txn.installment_no or 1) - 1)


def _shown_day_sql():
    months = sa_func.coalesce(FinancialTransaction.installment_no, 1) - 1
    return sa_case(
        (FinancialTransaction.credit_card_id.is_(None), FinancialTransaction.due_date),
        else_=FinancialTransaction.transaction_date + sa_func.make_interval(0, months),
    )


def _txn_to_dict(
    txn: FinancialTransaction,
    *,
    virtual_date: Optional[datetime] = None,
    virtual_due_date: Optional[datetime] = None,
    virtual_invoice_month: Optional[date] = None,
) -> dict:
    due = virtual_due_date if virtual_date else txn.due_date
    if virtual_date:
        # Ocorrência virtual não é uma linha real ainda: ninguém a confirmou.
        # Só os meses JÁ ENCERRADOS entram como pagos por estimativa (o
        # histórico não vira uma fileira de "pendente" para sempre, e a Central
        # de Ações não lista um ano de contas antigas). O mês corrente e os
        # futuros ficam pendentes até o "Pagar" — é a confirmação que move o
        # valor de "previsto" para "executado". Antes, qualquer ocorrência
        # cujo vencimento já tinha passado, mesmo dentro do mês corrente,
        # chegava "paga" sem ninguém ter pago, com seta de desfazer.
        now = clock.now()
        due_aware = due if due.tzinfo else due.replace(tzinfo=timezone.utc)
        is_paid = (due_aware.year, due_aware.month) < (now.year, now.month)
        paid_at = None
    else:
        is_paid = txn.is_paid
        paid_at = txn.paid_at
    return {
        "id": f"{txn.id}:{virtual_date.date().isoformat()}" if virtual_date else str(txn.id),
        "transaction_type": txn.transaction_type,
        "amount": txn.amount,
        "amount_brl": txn.amount_brl,
        "currency": txn.currency,
        "description": txn.description,
        "notes": txn.notes,
        "category_id": txn.category_id,
        "category_name": txn.category.name if txn.category else None,
        "category_color": txn.category.color if txn.category else None,
        "bank_account_id": txn.bank_account_id,
        "bank_account_name": txn.bank_account.name if txn.bank_account else None,
        "to_bank_account_id": txn.to_bank_account_id,
        "to_bank_account_name": txn.to_bank_account.name if txn.to_bank_account else None,
        "credit_card_id": txn.credit_card_id,
        "credit_card_name": txn.credit_card.name if txn.credit_card else None,
        "invoice_month": virtual_invoice_month if virtual_date else txn.invoice_month,
        "transaction_date": virtual_date or txn.transaction_date,
        "due_date": due,
        "day": _shown_day(txn, virtual_date or txn.transaction_date, due),
        "is_paid": is_paid,
        "paid_at": paid_at,
        "is_recurring": txn.is_recurring,
        # Uma ocorrência materializada (pago/editado) vira uma linha comum com
        # is_recurring=False — sem isso o frontend perde todo sinal de que ela
        # veio de uma série assim que é paga, e o selo "Pago"/"Desfazer" some.
        "is_recurring_occurrence": txn.is_recurring or txn.recurring_parent_id is not None or virtual_date is not None,
        "recurrence_rule": txn.recurrence_rule,
        "installment_no": txn.installment_no,
        "installment_total": txn.installment_total,
        "source": txn.source,
        "is_virtual": virtual_date is not None,
        "tags": _parse_tags(txn.tags),
    }


def _txn_relations() -> tuple:
    """Eager-load de categoria e das duas contas.

    É função, não constante de módulo: `selectinload(Model.attr)` resolve o
    mapper na hora em que é avaliado, e no import de `service` nem todos os
    models do app foram importados ainda — o que quebrava a configuração dos
    mappers antes de qualquer query rodar."""
    return (
        selectinload(FinancialTransaction.category),
        selectinload(FinancialTransaction.bank_account),
        selectinload(FinancialTransaction.to_bank_account),
        selectinload(FinancialTransaction.credit_card),
    )


def _with_short_months(rule: str, base: datetime) -> str:
    """Conta do dia 31 vence no último dia nos meses mais curtos.

    Pelo RFC 5545 puro, "todo dia 31" PULA os meses sem dia 31: um aluguel
    criado em 31/01 sumia em fevereiro, abril, junho... O conjunto
    {28..dia} com BYSETPOS=-1 pega o maior dia que o mês tiver."""
    upper = rule.upper()
    if base.day <= 28 or "BYMONTHDAY" in upper or "BYDAY" in upper:
        return rule
    if "FREQ=MONTHLY" not in upper and "FREQ=YEARLY" not in upper:
        return rule
    days = ",".join(str(d) for d in range(28, base.day + 1))
    month = f";BYMONTH={base.month}" if "FREQ=YEARLY" in upper else ""
    return f"{rule}{month};BYMONTHDAY={days};BYSETPOS=-1"


def expand_recurring(
    txn: FinancialTransaction,
    window_start: datetime,
    window_end: datetime,
    max_occurrences: int = 120,
) -> list[datetime]:
    """Occurrence datetimes of a recurring template inside [start, end], beyond
    the template's own date (which is a real row already)."""
    if not txn.recurrence_rule:
        return []
    base = txn.transaction_date
    if base.tzinfo is None:
        base = base.replace(tzinfo=timezone.utc)
    try:
        rule = rrulestr(_with_short_months(txn.recurrence_rule, base), dtstart=base)
    except (ValueError, TypeError) as exc:
        logger.warning("Invalid RRULE on transaction %s: %s", txn.id, exc)
        return []
    occurrences = []
    for occurrence in rule:
        if occurrence <= base:
            continue
        if occurrence > window_end:
            break
        if occurrence >= window_start:
            occurrences.append(occurrence)
        if len(occurrences) >= max_occurrences:
            break
    return occurrences


def _search_condition(search: str, user_id: uuid.UUID):
    """Descrição, observação, categoria ou valor: é o que o campo de busca
    promete. "50,90" e "50.90" acham o lançamento de R$ 50,90."""
    # % e _ digitados são texto, não curinga.
    escaped = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    like = f"%{escaped}%"
    conditions = [
        FinancialTransaction.description.ilike(like, escape="\\"),
        FinancialTransaction.notes.ilike(like, escape="\\"),
        FinancialTransaction.category_id.in_(
            select(FinanceCategory.id).where(
                FinanceCategory.user_id == user_id, FinanceCategory.name.ilike(like, escape="\\")
            )
        ),
    ]
    number = search.strip().removeprefix("R$").strip()
    if "," in number:
        number = number.replace(".", "").replace(",", ".")
    try:
        value = Decimal(number)
        if value.is_finite():
            conditions.append(sa_func.round(FinancialTransaction.amount, 2) == value)
    except ArithmeticError:
        pass
    return or_(*conditions)


def _window(date_from: Optional[datetime], date_to: Optional[datetime]) -> tuple[Optional[datetime], Optional[datetime]]:
    """Datas sem fuso são UTC, como o resto do banco. "Até 31/12", sem hora,
    inclui o dia 31 inteiro."""
    if date_from is not None and date_from.tzinfo is None:
        date_from = date_from.replace(tzinfo=timezone.utc)
    if date_to is not None and date_to.tzinfo is None:
        if date_to.time() == datetime.min.time():
            date_to += timedelta(days=1, microseconds=-1)
        date_to = date_to.replace(tzinfo=timezone.utc)
    return date_from, date_to


async def list_transactions(
    user_id: uuid.UUID,
    db: AsyncSession,
    *,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    category_id: Optional[uuid.UUID] = None,
    transaction_type: Optional[str] = None,
    search: Optional[str] = None,
    tag: Optional[str] = None,
    account_id: Optional[uuid.UUID] = None,
    holder: Optional[str] = None,
    credit_card_id: Optional[uuid.UUID] = None,
    cards_only: bool = False,
    paid: Optional[bool] = None,
    by_day: bool = False,
    ascending: bool = False,
    page: int = 1,
    per_page: int = 50,
) -> dict:
    """Filtered listing; expands recurring templates virtually inside the window.

    A janela vale para o vencimento, que é o mês a que o gasto pertence. Com
    `by_day`, vale para o dia em que aconteceu: é o que a lista de lançamentos
    mostra, senão a compra de ontem no cartão só surgiria com a fatura."""
    date_from, date_to = _window(date_from, date_to)
    anchor = _shown_day_sql() if by_day else FinancialTransaction.due_date
    query = (
        select(FinancialTransaction)
        .options(*_txn_relations())
        .where(
            FinancialTransaction.user_id == user_id,
            FinancialTransaction.deleted_at.is_(None),
        )
    )
    if category_id:
        query = query.where(FinancialTransaction.category_id == category_id)
    if account_id:
        # Uma transferência aparece no extrato das duas contas envolvidas.
        query = query.where(
            or_(
                FinancialTransaction.bank_account_id == account_id,
                FinancialTransaction.to_bank_account_id == account_id,
            )
        )
    if holder:
        holder_accounts = select(BankAccount.id).where(
            BankAccount.user_id == user_id, holder_condition(holder)
        )
        # Compra no cartão não tem conta bancária: pertence ao titular do
        # CARTÃO. Sem isto, qualquer filtro de titular (inclusive "Eu")
        # escondia todo o gasto de cartão.
        holder_cards = select(CreditCard.id).where(
            CreditCard.user_id == user_id, holder_matches(CreditCard.holder, holder)
        )
        query = query.where(
            or_(
                FinancialTransaction.bank_account_id.in_(holder_accounts),
                FinancialTransaction.to_bank_account_id.in_(holder_accounts),
                FinancialTransaction.credit_card_id.in_(holder_cards),
            )
        )
    if credit_card_id:
        query = query.where(FinancialTransaction.credit_card_id == credit_card_id)
    elif cards_only:
        query = query.where(FinancialTransaction.credit_card_id.isnot(None))
    if transaction_type:
        query = query.where(FinancialTransaction.transaction_type == transaction_type)
    if search:
        query = query.where(_search_condition(search, user_id))
    # Bound at the SQL level too (ix_financial_transactions_active covers
    # user_id+due_date) instead of always pulling the user's whole history —
    # a recurring template's own due_date can predate the window and still
    # be the source of occurrences inside it, so it's kept regardless of
    # date_from as long as it started before date_to. "Which month" a
    # transaction belongs to is its due_date, not transaction_date: a bill
    # entered in August due in October shows in October, not August.
    if date_to is not None:
        query = query.where(anchor <= date_to)
    if date_from is not None:
        query = query.where(or_(anchor >= date_from, FinancialTransaction.is_recurring.is_(True)))

    # No mesmo dia, o lançado por último vem primeiro. O id desempata de vez:
    # sem ele a ordem podia mudar entre uma página e a seguinte.
    result = await db.execute(
        query.order_by(anchor.desc(), FinancialTransaction.created_at.desc(), FinancialTransaction.id)
    )
    rows = list(result.scalars().all())

    # Ocorrências já materializadas (ver materialize_recurring_occurrence)
    # viram uma linha real, que a query acima já traz — sem isso a mesma
    # ocorrência apareceria duas vezes: a linha editada e o fantasma virtual
    # da data original que expand_recurring continuaria calculando.
    recurring_ids = [txn.id for txn in rows if txn.is_recurring and txn.recurrence_rule]
    materialized_dates = await _materialized_dates(recurring_ids, user_id, db)

    items: list[dict] = []
    for txn in rows:
        when = _shown_day(txn, txn.transaction_date, txn.due_date) if by_day else txn.due_date
        base_in_window = (date_from is None or when >= date_from) and (date_to is None or when <= date_to)
        if base_in_window:
            items.append(_txn_to_dict(txn))
        if txn.is_recurring and txn.recurrence_rule and date_to is not None:
            # A recorrência é gerada em cima de transaction_date (a data em
            # que a série foi criada define a cadência — todo dia 25, toda
            # semana etc.), mas cada ocorrência "pertence" ao mês do seu
            # vencimento. due_offset é a distância fixa entre as duas no
            # template; buscar ocorrências na janela deslocada por ele e
            # somar o offset de volta dá o vencimento de cada uma sem tocar
            # em expand_recurring (que segue trabalhando só com
            # transaction_date, sua própria unidade).
            skip_dates = materialized_dates.get(txn.id, set())
            if txn.credit_card:
                # No cartão a distância entre compra e vencimento muda de mês
                # para mês (depende do fechamento): não dá para somar um
                # offset fixo, cada ocorrência passa pelo ciclo da fatura.
                start = (date_from - timedelta(days=70)) if date_from else txn.transaction_date
                for occurrence in expand_recurring(txn, start, date_to):
                    month, due = card_schedule(txn.credit_card, occurrence)
                    when = occurrence if by_day else due
                    if occurrence.date() in skip_dates or when > date_to or (date_from and when < date_from):
                        continue
                    items.append(_txn_to_dict(
                        txn, virtual_date=occurrence, virtual_due_date=due, virtual_invoice_month=month))
                continue
            due_offset = txn.due_date - txn.transaction_date
            window_start = (date_from - due_offset) if date_from else txn.transaction_date
            window_end = date_to - due_offset
            for occurrence in expand_recurring(txn, window_start, window_end):
                if occurrence.date() in skip_dates:
                    continue
                items.append(_txn_to_dict(txn, virtual_date=occurrence, virtual_due_date=occurrence + due_offset))

    if tag:
        items = [item for item in items if tag in item["tags"]]
    if paid is not None:
        # Só aqui, não na consulta: a ocorrência virtual nasce pendente mesmo
        # quando o primeiro mês da série já foi pago.
        items = [item for item in items if item["is_paid"] == paid]

    items.sort(key=lambda item: item["day" if by_day else "due_date"], reverse=not ascending)
    total = len(items)
    start = (page - 1) * per_page

    def sum_of(kind: str) -> Decimal:
        return sum((i["amount_brl"] for i in items if i["transaction_type"] == kind), _ZERO)

    return {
        "items": items[start:start + per_page],
        "total": total,
        "income_total": sum_of("income"),
        "expense_total": sum_of("expense"),
        "page": page,
        "per_page": per_page,
    }


def _split_installments(total: Decimal, count: int) -> list[Decimal]:
    """Divide um total em `count` parcelas que somam exatamente o total.

    Arredonda cada parcela para baixo e joga o resto dos centavos na última —
    R$ 100 em 3x vira 33,33 / 33,33 / 33,34, não três vezes 33,33 (que
    perderia um centavo) nem três vezes 33,34 (que criaria dois)."""
    per = (total / count).quantize(_CENT, rounding=ROUND_DOWN)
    parts = [per] * (count - 1)
    parts.append(total - per * (count - 1))
    return parts


async def _validate_account(account_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> BankAccount:
    result = await db.execute(
        select(BankAccount).where(BankAccount.id == account_id, BankAccount.user_id == user_id)
    )
    account = result.scalar_one_or_none()
    if not account:
        raise NotFoundError("Conta não encontrada")
    return account


async def _validate_card(card_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> CreditCard:
    result = await db.execute(select(CreditCard).where(CreditCard.id == card_id, CreditCard.user_id == user_id))
    card = result.scalar_one_or_none()
    if not card:
        raise NotFoundError("Cartão não encontrado")
    return card


def card_schedule(card: CreditCard, purchase: datetime, months_ahead: int = 0) -> tuple[date, datetime]:
    """(mês da fatura, vencimento) de uma compra. `months_ahead` é o número da
    parcela menos um: a 3ª parcela cai duas faturas depois da compra."""
    cycle = billing.cycle_for(card.closing_day, card.due_day)
    month = billing.add_months(billing.invoice_month_for(purchase.date(), cycle), months_ahead)
    return month, invoice_due(card, month)


def invoice_due(card: CreditCard, month: date) -> datetime:
    due = billing.due_date(month, billing.cycle_for(card.closing_day, card.due_day))
    return datetime(due.year, due.month, due.day, 12, tzinfo=timezone.utc)


def _card_purchase_paid(month: date) -> bool:
    """Compra de fatura de mês já encerrado nasce paga (estimativa, sem
    `paid_at`), igual às recorrências: quem cadastra o histórico não vai
    "pagar" fatura por fatura do ano passado."""
    now = clock.now()
    return (month.year, month.month) < (now.year, now.month)


async def create_transaction(user_id: uuid.UUID, data: dict, db: AsyncSession) -> dict:
    txn_type = data["transaction_type"]
    card: Optional[CreditCard] = None
    if data.get("credit_card_id"):
        if txn_type == "transfer":
            raise ValidationError("Para pagar uma fatura, use Pagar fatura na tela do cartão")
        if data.get("bank_account_id"):
            raise ValidationError("Escolha a conta ou o cartão, não os dois")
        card = await _validate_card(data["credit_card_id"], user_id, db)
    if data.get("category_id"):
        await _get_category(data["category_id"], user_id, db)
    if data.get("bank_account_id"):
        await _validate_account(data["bank_account_id"], user_id, db)

    to_account_id = data.get("to_bank_account_id")
    if txn_type == "transfer":
        if not to_account_id or not data.get("bank_account_id"):
            raise ValidationError("Transferência exige conta de origem e de destino")
        if to_account_id == data["bank_account_id"]:
            raise ValidationError("A conta de destino precisa ser diferente da de origem")
        await _validate_account(to_account_id, user_id, db)
    else:
        to_account_id = None

    count = int(data.get("installments") or 1)
    if count > 1 and data.get("recurrence_rule"):
        raise ValidationError("Uma transação parcelada não pode também ser recorrente")

    currency = data.get("currency") or "BRL"
    if data.get("fx_rate"):
        rate = Decimal(data["fx_rate"])
    elif currency != "BRL":
        # Sem UI de moeda estrangeira ainda — mas quando currency vier de
        # importação/API, trava a cotação real do dia em vez de assumir 1:1,
        # que mentiria no histórico assim que uma moeda estrangeira aparecer.
        rates = await get_fx_rates_to_brl({currency}, db)
        rate = rates.get(currency, _ONE)
    else:
        rate = _ONE
    amounts = _split_installments(data["amount"], count) if count > 1 else [data["amount"]]
    group_id = uuid.uuid4() if count > 1 else None
    base_date = data["transaction_date"]
    base_due = data.get("due_date") or base_date
    if base_due.tzinfo is None:
        base_due = base_due.replace(tzinfo=timezone.utc)
    now = clock.now()
    source = data.get("source") or ("installment" if count > 1 else "manual")

    created: list[FinancialTransaction] = []
    for index, part in enumerate(amounts):
        # Cada parcela vence um mês depois da anterior, igual à data de
        # lançamento — só a primeira herda um vencimento diferente da data
        # de lançamento quando o usuário informa um.
        due = base_due + relativedelta(months=index)
        # Vencimento no futuro fica pendente até o botão "Pagar" (ou o
        # worker de vencimento, no dia certo) confirmar — nunca marcado
        # pago sozinho só porque a linha foi criada.
        paid = due <= clock.end_of_today()
        if index == 0 and data.get("is_paid") is not None:
            paid = data["is_paid"]
        launched = base_date + relativedelta(months=index)
        invoice_month = None
        if card:
            # A data da compra é uma só; o que anda mês a mês é a fatura.
            launched = base_date
            invoice_month, due = card_schedule(card, base_date, index)
            paid = _card_purchase_paid(invoice_month)
        txn = FinancialTransaction(
            user_id=user_id,
            transaction_type=txn_type,
            amount=part,
            currency=currency,
            fx_rate=rate,
            amount_brl=part * rate,
            description=data.get("description"),
            notes=data.get("notes"),
            category_id=data.get("category_id") if txn_type != "transfer" else None,
            bank_account_id=data.get("bank_account_id"),
            to_bank_account_id=to_account_id,
            credit_card_id=card.id if card else None,
            invoice_month=invoice_month,
            transaction_date=launched,
            due_date=due,
            is_paid=paid,
            paid_at=now if paid and not card else None,
            # Parcelas nunca são recorrentes: é o que as mantém fora de
            # expand_recurring e elimina qualquer contagem em dobro.
            is_recurring=bool(data.get("recurrence_rule")) and count == 1,
            recurrence_rule=data.get("recurrence_rule") if count == 1 else None,
            installment_group_id=group_id,
            installment_no=index + 1 if count > 1 else None,
            installment_total=count if count > 1 else None,
            source=source,
            external_id=data.get("external_id"),
            tags=json.dumps(data.get("tags") or []),
        )
        db.add(txn)
        created.append(txn)

    await db.commit()
    first = created[0]
    await db.refresh(first, attribute_names=["category", "bank_account", "to_bank_account", "credit_card"])

    if first.transaction_type == "expense" and first.category_id:
        await _notify_if_budget_just_exceeded(
            user_id, first.category_id, first.amount_brl, first.due_date, db,
            account_id=first.bank_account_id,
        )

    # Digitar uma transação com descrição e categoria é o sinal de treino mais
    # direto que existe — a próxima vez que a mesma loja aparecer, já vem
    # categorizada. Só para lançamento manual: import/fatura já carregam sua
    # própria origem de sugestão e reaprender delas em massa seria ruído.
    if source == "manual" and first.category_id and first.description:
        await categorizer.learn_from_correction(user_id, first.description, first.category_id, db)
        await db.commit()

    return _txn_to_dict(first)


async def _get_transaction(txn_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> FinancialTransaction:
    result = await db.execute(
        select(FinancialTransaction)
        .options(*_txn_relations())
        .where(
            FinancialTransaction.id == txn_id,
            FinancialTransaction.user_id == user_id,
            FinancialTransaction.deleted_at.is_(None),
        )
    )
    txn = result.scalar_one_or_none()
    if not txn:
        raise NotFoundError("Transação não encontrada")
    return txn


async def materialize_recurring_occurrence(
    template_id: uuid.UUID, occurrence_date: date, user_id: uuid.UUID, db: AsyncSession,
) -> FinancialTransaction:
    """Vira ocorrência virtual (data calculada, sem linha própria) em linha
    real e independente do template — o único jeito de editar só ela, ex.:
    deslizar um vencimento que caiu num fim de semana sem mexer na série.

    Idempotente: reabrir a mesma ocorrência (mesmo template_id + data
    originalmente prevista) devolve a linha já materializada em vez de criar
    outra — do contrário, editar a mesma ocorrência duas vezes duplicaria.
    """
    existing = await db.execute(
        select(FinancialTransaction)
        .options(*_txn_relations())
        .where(
            FinancialTransaction.user_id == user_id,
            FinancialTransaction.recurring_parent_id == template_id,
            FinancialTransaction.recurring_occurrence_date == occurrence_date,
            FinancialTransaction.deleted_at.is_(None),
        )
    )
    found = existing.scalars().first()
    if found:
        return found

    template = await _get_transaction(template_id, user_id, db)
    if not template.is_recurring or not template.recurrence_rule:
        raise NotFoundError("Ocorrência não encontrada")

    base = template.transaction_date
    occurrence_dt = datetime.combine(occurrence_date, base.timetz())
    # Só materializa uma data que a regra realmente projeta — trava contra um
    # id de ocorrência forjado, que abriria uma linha fora da série.
    if not expand_recurring(template, occurrence_dt, occurrence_dt):
        raise NotFoundError("Ocorrência não encontrada")

    due = occurrence_dt + (template.due_date - base)
    invoice_month = None
    if template.credit_card:
        invoice_month, due = card_schedule(template.credit_card, occurrence_dt)
    txn = FinancialTransaction(
        user_id=user_id,
        transaction_type=template.transaction_type,
        amount=template.amount,
        currency=template.currency,
        fx_rate=template.fx_rate,
        amount_brl=template.amount_brl,
        description=template.description,
        notes=template.notes,
        category_id=template.category_id,
        bank_account_id=template.bank_account_id,
        to_bank_account_id=template.to_bank_account_id,
        credit_card_id=template.credit_card_id,
        invoice_month=invoice_month,
        transaction_date=occurrence_dt,
        due_date=due,
        is_paid=False,
        paid_at=None,
        is_recurring=False,
        recurring_parent_id=template.id,
        recurring_occurrence_date=occurrence_date,
        source=template.source,
        tags=template.tags,
    )
    db.add(txn)
    await db.commit()
    await db.refresh(txn, attribute_names=["category", "bank_account", "to_bank_account", "credit_card"])
    return txn


def _parse_txn_id(txn_id: str) -> tuple[uuid.UUID, Optional[date]]:
    """"{uuid}" ou "{uuid}:{AAAA-MM-DD}". Qualquer outra coisa é um id que não
    existe (404), não um erro interno."""
    raw_id, _, raw_date = str(txn_id).partition(":")
    try:
        return uuid.UUID(raw_id), date.fromisoformat(raw_date) if raw_date else None
    except ValueError as exc:
        raise NotFoundError("Transação não encontrada") from exc


async def _resolve_txn_id(txn_id: str, user_id: uuid.UUID, db: AsyncSession) -> uuid.UUID:
    """Um id de transação normal já é um UUID; um id de ocorrência virtual é
    "{template_id}:{data-iso}" (ver _txn_to_dict) — editar essa ocorrência
    materializa a linha na hora, para o resto do fluxo de update seguir
    igual a uma transação qualquer."""
    row_id, occurrence = _parse_txn_id(txn_id)
    if occurrence is None:
        return row_id
    return (await materialize_recurring_occurrence(row_id, occurrence, user_id, db)).id


_CLEARABLE_FIELDS = {
    "category_id", "bank_account_id", "credit_card_id", "description", "notes", "recurrence_rule",
}


async def _reschedule_card_purchase(
    txn: FinancialTransaction, updates: dict, user_id: uuid.UUID, db: AsyncSession
) -> None:
    """Mudou o cartão ou a data da compra: ela pode ter trocado de fatura.
    `invoice_month` explícito vence (o "mover para a próxima fatura")."""
    if txn.transaction_type == "transfer":
        return
    if txn.credit_card_id is None:
        if "credit_card_id" in updates and txn.invoice_month is not None:
            txn.invoice_month = None
            if "due_date" not in updates:
                txn.due_date = txn.transaction_date
            txn.is_paid = txn.due_date <= clock.end_of_today()
        return
    if not ({"credit_card_id", "transaction_date", "invoice_month"} & updates.keys()):
        return
    card = await _validate_card(txn.credit_card_id, user_id, db)
    if updates.get("invoice_month"):
        month = updates["invoice_month"].replace(day=1)
    else:
        month, _ = card_schedule(card, txn.transaction_date, (txn.installment_no or 1) - 1)
    txn.invoice_month, txn.due_date = month, invoice_due(card, month)
    txn.is_paid, txn.paid_at = _card_purchase_paid(month), None


async def _split_series(txn_id: str, user_id: uuid.UUID, db: AsyncSession) -> uuid.UUID:
    """"Este e os próximos": encerra a série na véspera da ocorrência e abre
    outra igual a partir dela, que é a que recebe a edição. O aluguel que subiu
    em janeiro não reescreve o que foi pago até dezembro."""
    row_id, since = _parse_txn_id(txn_id)
    template = await _get_transaction(row_id, user_id, db)
    if since is None:
        if not template.recurring_parent_id:
            return template.id  # o próprio início da série (ou lançamento avulso)
        since = template.recurring_occurrence_date
        template = await _get_transaction(template.recurring_parent_id, user_id, db)
    if since <= template.transaction_date.date():
        return template.id
    rule = template.recurrence_rule
    starts = datetime.combine(since, template.transaction_date.timetz())
    if not expand_recurring(template, starts, starts):
        raise NotFoundError("Ocorrência não encontrada")
    due, invoice_month = starts + (template.due_date - template.transaction_date), None
    if template.credit_card:
        invoice_month, due = card_schedule(template.credit_card, starts)
    fresh = FinancialTransaction(
        user_id=user_id, transaction_date=starts, due_date=due, invoice_month=invoice_month,
        is_paid=False, is_recurring=True, recurrence_rule=rule,
        **{f: getattr(template, f) for f in (
            "transaction_type", "amount", "currency", "fx_rate", "amount_brl", "description", "notes",
            "category_id", "bank_account_id", "to_bank_account_id", "credit_card_id", "source", "tags")},
    )
    await _delete_series(template, user_id, db, since=since)
    db.add(fresh)
    await db.commit()
    return fresh.id


async def update_transaction(
    txn_id: str, user_id: uuid.UUID, updates: dict, db: AsyncSession, *, scope: str = "one"
) -> dict:
    if scope == "future":
        txn_id = str(await _split_series(txn_id, user_id, db))
    real_id = await _resolve_txn_id(txn_id, user_id, db)
    txn = await _get_transaction(real_id, user_id, db)
    old_category_id = txn.category_id
    if updates.get("category_id"):
        await _get_category(updates["category_id"], user_id, db)
    for field in ("bank_account_id", "to_bank_account_id"):
        if updates.get(field):
            await _validate_account(updates[field], user_id, db)
    if updates.get("credit_card_id"):
        await _validate_card(updates["credit_card_id"], user_id, db)
        if updates.get("bank_account_id"):
            raise ValidationError("Escolha a conta ou o cartão, não os dois")
        updates["bank_account_id"] = None
    elif updates.get("bank_account_id") and txn.credit_card_id and txn.transaction_type != "transfer":
        updates["credit_card_id"] = None  # passou do cartão para a conta
    paid = updates.pop("is_paid", None)
    for field, value in updates.items():
        # O router só repassa o que veio no corpo: null explícito nestes
        # campos é "tirar a categoria/conta", que antes era ignorado.
        if value is None and field not in _CLEARABLE_FIELDS:
            continue
        if field == "tags":
            txn.tags = json.dumps(value)
        elif field == "recurrence_rule":
            txn.recurrence_rule = value
            txn.is_recurring = value is not None
        else:
            setattr(txn, field, value)
    await _reschedule_card_purchase(txn, updates, user_id, db)
    if paid is not None and txn.credit_card_id is None and paid != txn.is_paid:
        txn.is_paid, txn.paid_at = paid, clock.now() if paid else None
    # amount_brl é o que toda agregação soma; deixá-lo defasado após uma
    # edição de valor faria os totais divergirem do extrato em silêncio.
    txn.amount_brl = txn.amount * (txn.fx_rate or _ONE)
    await db.commit()
    await db.refresh(txn, attribute_names=["category", "bank_account", "to_bank_account", "credit_card"])

    # Trocar a categoria é uma correção deliberada — o sinal de treino mais
    # forte que existe, inclusive sobre uma sugestão de IA aceita antes.
    new_category_id = updates.get("category_id")
    if new_category_id and new_category_id != old_category_id and txn.description:
        await categorizer.learn_from_correction(user_id, txn.description, new_category_id, db)
        await db.commit()

    return _txn_to_dict(txn)


async def mark_transaction_paid(txn_id: str, user_id: uuid.UUID, db: AsyncSession) -> dict:
    """Botão "Pagar"/check — confirma que o lançamento (ou a ocorrência
    daquele mês, se recorrente) de fato aconteceu. `txn_id` também aceita o
    id de uma ocorrência virtual ("{template_id}:{data-iso}") — antes ela
    nunca podia ser marcada porque sempre chegava com is_paid=True estimado
    (ver _txn_to_dict); confirmar materializa a ocorrência primeiro, igual a
    editar. Idempotente: clicar de novo numa transação já paga só devolve o
    estado atual."""
    real_id = await _resolve_txn_id(txn_id, user_id, db)
    txn = await _get_transaction(real_id, user_id, db)
    if txn.credit_card_id:
        raise ValidationError("Compra no cartão é quitada ao pagar a fatura")
    if not txn.is_paid:
        txn.is_paid = True
        txn.paid_at = clock.now()
        await db.commit()
        await db.refresh(txn, attribute_names=["category", "bank_account", "to_bank_account", "credit_card"])
    return _txn_to_dict(txn)


async def mark_transaction_unpaid(txn_id: str, user_id: uuid.UUID, db: AsyncSession) -> dict:
    """Desfaz uma confirmação — para o caso de marcar "pago" ou uma
    ocorrência recorrente por engano, ou para corrigir a estimativa
    automática de uma ocorrência virtual já vencida (ver _txn_to_dict) que
    na prática não aconteceu naquele mês. Mesma materialização de uma
    ocorrência virtual que `mark_transaction_paid` faz."""
    real_id = await _resolve_txn_id(txn_id, user_id, db)
    txn = await _get_transaction(real_id, user_id, db)
    if txn.credit_card_id:
        raise ValidationError("Compra no cartão é quitada ao pagar a fatura")
    if txn.is_paid:
        txn.is_paid = False
        txn.paid_at = None
        await db.commit()
        await db.refresh(txn, attribute_names=["category", "bank_account", "to_bank_account", "credit_card"])
    return _txn_to_dict(txn)


async def delete_transaction(
    txn_id: str,
    user_id: uuid.UUID,
    db: AsyncSession,
    *,
    scope: str = "one",
) -> int:
    """Soft-delete. `scope` vale para parcelamentos e recorrências:
    one = só este · future = este e os seguintes · all = a série inteira.

    Numa recorrência, "future" ENCERRA a série na véspera: os meses anteriores
    continuam no histórico. Antes só dava para apagar o template, e cancelar a
    Netflix apagava também todo o gasto passado com ela."""
    now = datetime.now(timezone.utc)
    row_id, occurrence_date = _parse_txn_id(txn_id)
    if occurrence_date:
        template = await _get_transaction(row_id, user_id, db)
        if scope == "one":
            row = await materialize_recurring_occurrence(template.id, occurrence_date, user_id, db)
            row.deleted_at = now
            await db.commit()
            return 1
        return await _delete_series(template, user_id, db, since=None if scope == "all" else occurrence_date)

    txn = await _get_transaction(row_id, user_id, db)
    if txn.recurring_parent_id and scope != "one":
        template = await _get_transaction(txn.recurring_parent_id, user_id, db)
        return await _delete_series(
            template, user_id, db, since=None if scope == "all" else txn.recurring_occurrence_date)
    if txn.is_recurring and scope != "one":
        # Primeiro mês da série: "este e os próximos" já é a série inteira.
        return await _delete_series(txn, user_id, db)

    if txn.source == "invoice_payment":
        # Apagar o pagamento reabre a fatura: quem sabe fazer isso é o cartão.
        from src.cards.ledger import undo_payment
        await undo_payment(txn.id, user_id, db)
        return 1

    if scope == "one" or not txn.installment_group_id:
        txn.deleted_at = now
        await db.commit()
        return 1

    query = select(FinancialTransaction).where(
        FinancialTransaction.user_id == user_id,
        FinancialTransaction.installment_group_id == txn.installment_group_id,
        FinancialTransaction.deleted_at.is_(None),
    )
    if scope == "future":
        # Pelo número da parcela: no cartão todas têm a mesma data de compra.
        query = query.where(FinancialTransaction.installment_no >= txn.installment_no)

    rows = list((await db.execute(query)).scalars().all())
    for row in rows:
        row.deleted_at = now
    await db.commit()
    return len(rows)


async def restore_transaction(txn_id: str, user_id: uuid.UUID, db: AsyncSession) -> None:
    """Desfaz a exclusão de UM lançamento (o "Desfazer" do aviso).

    Uma ocorrência recorrente ainda virtual, ao ser excluída, deixa uma linha
    apagada marcando que aquele mês não existe: desfazer é remover a marca, e a
    ocorrência volta a ser calculada como antes."""
    row_id, occurrence_date = _parse_txn_id(txn_id)
    query = select(FinancialTransaction).where(
        FinancialTransaction.user_id == user_id, FinancialTransaction.deleted_at.is_not(None))
    if occurrence_date:
        query = query.where(
            FinancialTransaction.recurring_parent_id == row_id,
            FinancialTransaction.recurring_occurrence_date == occurrence_date,
        )
    else:
        query = query.where(FinancialTransaction.id == row_id)
    row = (await db.execute(query)).scalars().first()
    if row is None or row.source == "invoice_payment":
        raise NotFoundError("Lançamento não encontrado")
    if occurrence_date:
        await db.delete(row)
    else:
        row.deleted_at = None
    await db.commit()


async def _delete_series(
    template: FinancialTransaction, user_id: uuid.UUID, db: AsyncSession, *, since: Optional[date] = None
) -> int:
    """Apaga a recorrência toda (`since=None`) ou de uma data em diante."""
    now = datetime.now(timezone.utc)
    children = select(FinancialTransaction).where(
        FinancialTransaction.user_id == user_id,
        FinancialTransaction.recurring_parent_id == template.id,
        FinancialTransaction.deleted_at.is_(None),
    )
    if since is not None:
        children = children.where(FinancialTransaction.recurring_occurrence_date >= since)
    rows = list((await db.execute(children)).scalars().all())
    for row in rows:
        row.deleted_at = now
    if since is None or since <= template.transaction_date.date():
        template.deleted_at = now
    else:
        parts = [p for p in template.recurrence_rule.removeprefix("RRULE:").split(";")
                 if not p.upper().startswith(("UNTIL=", "COUNT="))]
        until = since - timedelta(days=1)
        template.recurrence_rule = ";".join([*parts, f"UNTIL={until:%Y%m%d}T235959Z"])
    await db.commit()
    return len(rows) + 1


# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------

def _month_bounds(month: str) -> tuple[datetime, datetime]:
    year, mon = int(month[:4]), int(month[5:7])
    start = datetime(year, mon, 1, tzinfo=timezone.utc)
    end = datetime(year + 1, 1, 1, tzinfo=timezone.utc) if mon == 12 else datetime(year, mon + 1, 1, tzinfo=timezone.utc)
    return start, end - timedelta(microseconds=1)


async def get_summary(
    user_id: uuid.UUID,
    month: str,
    db: AsyncSession,
    *,
    account_id: Optional[uuid.UUID] = None,
    holder: Optional[str] = None,
) -> dict:
    """Monthly totals + expenses by category + 12-month flow, recurrences included."""
    start, end = _month_bounds(month)
    series_start = (start - timedelta(days=365)).replace(day=1)

    listing = await list_transactions(
        user_id, db, date_from=series_start, date_to=end, per_page=100_000,
        account_id=account_id, holder=holder,
    )
    items = listing["items"]

    def month_key(dt: datetime) -> str:
        return f"{dt.year:04d}-{dt.month:02d}"

    current = [i for i in items if start <= i["due_date"] <= end]
    income = sum((i["amount_brl"] for i in current if i["transaction_type"] == "income"), _ZERO)
    expense = sum((i["amount_brl"] for i in current if i["transaction_type"] == "expense"), _ZERO)

    # previous month for variation
    prev_month_end = start - timedelta(microseconds=1)
    prev_start = prev_month_end.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    prev = [i for i in items if prev_start <= i["due_date"] <= prev_month_end]
    prev_income = sum((i["amount_brl"] for i in prev if i["transaction_type"] == "income"), _ZERO)
    prev_expense = sum((i["amount_brl"] for i in prev if i["transaction_type"] == "expense"), _ZERO)

    def variation(current_val: Decimal, prev_val: Decimal) -> Optional[Decimal]:
        if prev_val == _ZERO:
            return None
        return (current_val - prev_val) / prev_val

    # expenses by category (current month)
    groups = dict((await db.execute(
        select(FinanceCategory.id, FinanceCategory.budget_group).where(FinanceCategory.user_id == user_id))).all())
    by_cat: dict[str, dict] = {}
    for item in current:
        if item["transaction_type"] != "expense":
            continue
        key = str(item["category_id"] or "none")
        if key not in by_cat:
            by_cat[key] = {
                "category_id": item["category_id"],
                "category_name": item["category_name"] or "Sem categoria",
                "category_color": item["category_color"],
                "budget_group": groups.get(item["category_id"]),
                "value": _ZERO,
            }
        by_cat[key]["value"] += item["amount_brl"]
    by_category = sorted(by_cat.values(), key=lambda c: c["value"], reverse=True)
    for cat in by_category:
        cat["pct"] = cat["value"] / expense if expense > _ZERO else _ZERO

    # 12-month series
    months: dict[str, dict] = {}
    cursor = series_start
    while cursor <= end:
        months[month_key(cursor)] = {"month": month_key(cursor), "income": _ZERO, "expense": _ZERO}
        cursor = datetime(cursor.year + 1, 1, 1, tzinfo=timezone.utc) if cursor.month == 12 else datetime(cursor.year, cursor.month + 1, 1, tzinfo=timezone.utc)
    for item in items:
        bucket = months.get(month_key(item["due_date"]))
        if bucket is None:
            continue
        if item["transaction_type"] == "income":
            bucket["income"] += item["amount_brl"]
        elif item["transaction_type"] == "expense":
            bucket["expense"] += item["amount_brl"]

    return {
        "month": month,
        "income": income,
        "expense": expense,
        "net": income - expense,
        "income_prev_pct": variation(income, prev_income),
        "expense_prev_pct": variation(expense, prev_expense),
        "by_category": by_category,
        "monthly_series": list(months.values())[-12:],
    }


# ---------------------------------------------------------------------------
# Budgets
# ---------------------------------------------------------------------------

async def _month_spend_for_category(
    user_id: uuid.UUID,
    category_id: uuid.UUID,
    on_date: datetime,
    db: AsyncSession,
    *,
    account_id: Optional[uuid.UUID] = None,
) -> Decimal:
    """Gasto do mês na categoria, em BRL — via `list_transactions` (não SQL
    puro) para enxergar ocorrências recorrentes virtuais, do mesmo jeito que
    `get_summary` já faz. Antes disso divergiam: o orçamento não via uma
    despesa recorrente que ainda não virou linha, e `get_summary` via."""
    start, end = _month_bounds(f"{on_date.year:04d}-{on_date.month:02d}")
    listing = await list_transactions(
        user_id, db, date_from=start, date_to=end,
        category_id=category_id, transaction_type="expense", per_page=100_000,
        account_id=account_id,
    )
    return sum((item["amount_brl"] for item in listing["items"]), _ZERO)


async def _notify_if_budget_just_exceeded(
    user_id: uuid.UUID,
    category_id: uuid.UUID,
    txn_amount: Decimal,
    txn_date: datetime,
    db: AsyncSession,
    *,
    account_id: Optional[uuid.UUID] = None,
) -> None:
    """Fire a notification the moment a category's monthly spend crosses its
    budget — not on every subsequent transaction once already over.

    A despesa conta para dois tetos ao mesmo tempo: o da carteira em que ela
    caiu e o consolidado. Cada um é medido contra o gasto do seu próprio
    escopo, senão o orçamento da carteira estouraria com gasto de outra."""
    query = select(FinanceBudget).where(
        FinanceBudget.user_id == user_id, FinanceBudget.category_id == category_id
    )
    if account_id is None:
        query = query.where(FinanceBudget.bank_account_id.is_(None))
    else:
        query = query.where(
            or_(
                FinanceBudget.bank_account_id.is_(None),
                FinanceBudget.bank_account_id == account_id,
            )
        )
    budgets = (await db.execute(query)).scalars().all()
    if not budgets:
        return

    category = None
    for budget in budgets:
        scope = budget.bank_account_id
        spend_after = await _month_spend_for_category(
            user_id, category_id, txn_date, db, account_id=scope
        )
        spend_before = spend_after - txn_amount
        if not (spend_before <= budget.amount < spend_after):
            continue
        from src.notifications.service import create_notification
        if category is None:
            category = await _get_category(category_id, user_id, db)
        await create_notification(
            user_id, "budget_exceeded",
            f"Orçamento de {category.name} estourado",
            f"Você gastou {format_brl(spend_after)} de {format_brl(budget.amount)} neste mês.",
            db,
        )


async def list_budgets(
    user_id: uuid.UUID,
    db: AsyncSession,
    *,
    account_id: Optional[uuid.UUID] = None,
    holder: Optional[str] = None,
) -> list[dict]:
    """Orçamentos da carteira escolhida — ou os consolidados, quando nenhuma
    está ativa. Um teto por categoria valia para todas as contas somadas, o
    que inviabiliza administrar duas carteiras (a própria e a de outra
    pessoa) com limites independentes."""
    query = (
        select(FinanceBudget, FinanceCategory)
        .join(FinanceCategory, FinanceCategory.id == FinanceBudget.category_id)
        .where(FinanceBudget.user_id == user_id)
        .order_by(FinanceCategory.name)
    )
    query = query.where(
        FinanceBudget.bank_account_id == account_id if account_id
        else FinanceBudget.bank_account_id.is_(None)
    )
    result = await db.execute(query)
    rows = result.all()
    now = clock.now()
    start, end = _month_bounds(f"{now.year:04d}-{now.month:02d}")
    # Uma única listagem do mês para todos os orçamentos, em vez de uma
    # query por orçamento — e reaproveita expand_recurring, então enxerga
    # despesas recorrentes que ainda não viraram linha, como get_summary.
    listing = await list_transactions(
        user_id, db, date_from=start, date_to=end, transaction_type="expense", per_page=100_000,
        account_id=account_id, holder=holder,
    )
    spend_by_category: dict[uuid.UUID, Decimal] = {}
    for item in listing["items"]:
        if item["category_id"] is None:
            continue
        spend_by_category[item["category_id"]] = spend_by_category.get(item["category_id"], _ZERO) + item["amount_brl"]

    budgets = []
    for budget, category in rows:
        spent = spend_by_category.get(category.id, _ZERO)
        budgets.append({
            "id": budget.id,
            "category_id": category.id,
            "category_name": category.name,
            "category_color": category.color,
            "bank_account_id": budget.bank_account_id,
            "amount": budget.amount,
            "period": budget.period,
            "spent": spent,
            "pct_used": (spent / budget.amount) if budget.amount > _ZERO else _ZERO,
        })
    return budgets


async def upsert_budget(
    user_id: uuid.UUID,
    category_id: uuid.UUID,
    amount: Decimal,
    db: AsyncSession,
    *,
    account_id: Optional[uuid.UUID] = None,
) -> dict:
    await _get_category(category_id, user_id, db)  # 404 if not owned
    if account_id is not None:
        await _validate_account(account_id, user_id, db)  # 404 if not owned
    stmt = pg_insert(FinanceBudget).values(
        user_id=user_id, category_id=category_id, bank_account_id=account_id, amount=amount,
    ).on_conflict_do_update(
        constraint="uq_finance_budgets_user_category", set_={"amount": amount},
    )
    await db.execute(stmt)
    await db.commit()
    budgets = await list_budgets(user_id, db, account_id=account_id)
    return next(b for b in budgets if b["category_id"] == category_id)


async def delete_budget(
    user_id: uuid.UUID,
    category_id: uuid.UUID,
    db: AsyncSession,
    *,
    account_id: Optional[uuid.UUID] = None,
) -> None:
    query = select(FinanceBudget).where(
        FinanceBudget.user_id == user_id, FinanceBudget.category_id == category_id
    )
    query = query.where(
        FinanceBudget.bank_account_id == account_id if account_id
        else FinanceBudget.bank_account_id.is_(None)
    )
    result = await db.execute(query)
    budget = result.scalar_one_or_none()
    if not budget:
        raise NotFoundError("Orçamento não encontrado")
    await db.delete(budget)
    await db.commit()


# ---------------------------------------------------------------------------
# Savings goals
# ---------------------------------------------------------------------------


async def _get_goal(goal_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> FinanceGoal:
    result = await db.execute(
        select(FinanceGoal).where(FinanceGoal.id == goal_id, FinanceGoal.user_id == user_id)
    )
    goal = result.scalar_one_or_none()
    if not goal:
        raise NotFoundError("Meta não encontrada")
    return goal


def _goal_to_dict(goal: FinanceGoal) -> dict:
    pct = (goal.current_amount / goal.target_amount) if goal.target_amount > _ZERO else _ZERO
    if pct > _ONE:
        pct = _ONE
    return {
        "id": goal.id,
        "name": goal.name,
        "target_amount": goal.target_amount,
        "current_amount": goal.current_amount,
        "pct_complete": pct,
        "target_date": goal.target_date,
        "color": goal.color,
        "icon": goal.icon,
        "is_archived": goal.is_archived,
        "is_complete": goal.current_amount >= goal.target_amount,
        "created_at": goal.created_at,
    }


async def list_goals(user_id: uuid.UUID, db: AsyncSession, *, include_archived: bool = False) -> list[dict]:
    query = select(FinanceGoal).where(FinanceGoal.user_id == user_id)
    if not include_archived:
        query = query.where(FinanceGoal.is_archived.is_(False))
    result = await db.execute(query.order_by(FinanceGoal.created_at))
    return [_goal_to_dict(g) for g in result.scalars().all()]


async def create_goal(
    user_id: uuid.UUID,
    name: str,
    target_amount: Decimal,
    target_date: Optional[date],
    color: Optional[str],
    icon: Optional[str],
    db: AsyncSession,
) -> dict:
    goal = FinanceGoal(
        user_id=user_id, name=name, target_amount=target_amount,
        target_date=target_date, color=color, icon=icon,
    )
    db.add(goal)
    await db.commit()
    await db.refresh(goal)
    return _goal_to_dict(goal)


async def update_goal(user_id: uuid.UUID, goal_id: uuid.UUID, updates: dict, db: AsyncSession) -> dict:
    goal = await _get_goal(goal_id, user_id, db)
    for field, value in updates.items():
        # Só o prazo pode ser apagado: nulo nos outros campos é "não mexer".
        if value is not None or field == "target_date":
            setattr(goal, field, value)
    await db.commit()
    await db.refresh(goal)
    return _goal_to_dict(goal)


async def delete_goal(user_id: uuid.UUID, goal_id: uuid.UUID, db: AsyncSession) -> None:
    goal = await _get_goal(goal_id, user_id, db)
    await db.delete(goal)
    await db.commit()


async def contribute_to_goal(
    user_id: uuid.UUID, goal_id: uuid.UUID, amount: Decimal, note: Optional[str], db: AsyncSession
) -> dict:
    """Add (or, with a negative amount, withdraw) funds from a goal.

    Fires a one-time "goal_reached" notification the first time current_amount
    crosses target_amount — same crossing-edge pattern as budget-exceeded
    notifications in this module, so re-contributing after the goal is
    already complete doesn't re-notify every time.
    """
    if amount == _ZERO:
        raise ValidationError("O valor do aporte não pode ser zero")
    goal = await _get_goal(goal_id, user_id, db)
    if goal.current_amount + amount < _ZERO:
        raise ValidationError("A retirada é maior do que o valor guardado.")
    was_complete = goal.current_amount >= goal.target_amount
    goal.current_amount = goal.current_amount + amount

    contribution = FinanceGoalContribution(goal_id=goal.id, user_id=user_id, amount=amount, note=note)
    db.add(contribution)
    await db.commit()
    await db.refresh(goal)

    if not was_complete and goal.current_amount >= goal.target_amount:
        from src.notifications.service import create_notification
        await create_notification(
            user_id, "goal_reached",
            f'Meta "{goal.name}" concluída!',
            f"Você juntou {format_brl(goal.current_amount)}.",
            db,
        )

    return _goal_to_dict(goal)


async def list_goal_contributions(
    user_id: uuid.UUID, goal_id: uuid.UUID, db: AsyncSession
) -> list[FinanceGoalContribution]:
    await _get_goal(goal_id, user_id, db)  # 404/ownership check
    result = await db.execute(
        select(FinanceGoalContribution)
        .where(FinanceGoalContribution.goal_id == goal_id, FinanceGoalContribution.user_id == user_id)
        .order_by(FinanceGoalContribution.contributed_at.desc())
    )
    return list(result.scalars().all())
