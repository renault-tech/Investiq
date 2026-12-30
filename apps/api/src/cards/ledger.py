"""Livro do cartão: faturas montadas a partir das compras, e o pagamento delas.

Não existe "tabela de fatura" para compras lançadas à mão. Uma fatura é o
conjunto dos lançamentos de um cartão com o mesmo `invoice_month`, então ela
está sempre certa mesmo depois de editar, excluir ou mover uma compra.
(`card_invoices` guarda só os PDFs importados e o rascunho da revisão.)

Pagar é uma TRANSFERÊNCIA que sai da conta e não tem conta de destino: a
despesa já foi contada na compra, contar o pagamento também dobraria o gasto.
"""
import uuid
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.cards import billing
from src.cards.models import CardInvoice, CreditCard
from src.finance import service as finance
from src.finance.models import FinancialTransaction
from src.shared.exceptions import NotFoundError, ValidationError
from src.shared.holder_filter import holder_matches

_ZERO = Decimal("0")
_CENT = Decimal("0.01")
PAYMENT_SOURCE = "invoice_payment"
_PAST_MONTHS = 12
_FUTURE_MONTHS = 24
# Horizonte do "quanto já está comprometido" mostrado na tela.
_UPCOMING_MONTHS = 6


def _today() -> date:
    return datetime.now(timezone.utc).date()


def _signed(item: dict) -> Decimal:
    """Compra soma na fatura; estorno (receita no cartão) abate."""
    return item["amount_brl"] if item["transaction_type"] == "expense" else -item["amount_brl"]


def _at_noon(day: date) -> datetime:
    return datetime.combine(day, time(12), tzinfo=timezone.utc)


async def _entries_by_invoice(
    user_id: uuid.UUID, db: AsyncSession, today: date, *, card_id: Optional[uuid.UUID] = None
) -> dict[tuple[uuid.UUID, date], list[dict]]:
    this_month = today.replace(day=1)
    listing = await finance.list_transactions(
        user_id, db, credit_card_id=card_id, cards_only=True, per_page=100_000,
        date_from=_at_noon(billing.add_months(this_month, -_PAST_MONTHS)) - timedelta(days=1),
        date_to=_at_noon(billing.add_months(this_month, _FUTURE_MONTHS)),
    )
    grouped: dict[tuple[uuid.UUID, date], list[dict]] = defaultdict(list)
    for item in listing["items"]:
        month = item["invoice_month"] or item["due_date"].date().replace(day=1)
        grouped[(item["credit_card_id"], month)].append(item)
    return grouped


def summarize_invoice(card: CreditCard, month: date, items: list[dict], today: date) -> dict:
    cycle = billing.cycle_for(card.closing_day, card.due_day)
    purchases = [i for i in items if i["transaction_type"] != "transfer"]
    payments = [i for i in items if i["transaction_type"] == "transfer"]
    total = sum((_signed(i) for i in purchases), _ZERO)
    paid = sum((i["amount_brl"] for i in payments), _ZERO)
    # Pago sem data de pagamento = estimativa (histórico cadastrado depois, ou
    # fatura importada antes de existir o "pagar"): não há o que cobrar.
    settled = sum((_signed(i) for i in purchases if i["is_paid"] and i["paid_at"] is None), _ZERO)
    remaining = max(_ZERO, (total - settled - paid).quantize(_CENT))
    # No limite do banco só pesa o que já foi comprado: a assinatura que ainda
    # vai ser cobrada em março não ocupa limite hoje.
    not_yet = sum((_signed(i) for i in purchases
                   if i["is_virtual"] and i["transaction_date"].date() > today), _ZERO)
    return {
        "month": f"{month:%Y-%m}",
        "total": total,
        "paid": paid + settled,
        "remaining": remaining,
        "limit_used": max(_ZERO, remaining - max(_ZERO, not_yet)),
        "closing_date": billing.closing_date(month, cycle),
        "due_date": billing.due_date(month, cycle),
        "count": len(purchases),
        "status": billing.invoice_status(
            month, cycle, today, remaining=remaining > _ZERO,
            partially_paid=bool(payments), empty=not purchases),
    }


async def _user_cards(user_id: uuid.UUID, db: AsyncSession) -> list[CreditCard]:
    result = await db.execute(
        select(CreditCard).where(CreditCard.user_id == user_id).order_by(CreditCard.created_at))
    return list(result.scalars().all())


async def get_overview(user_id: uuid.UUID, db: AsyncSession) -> list[dict]:
    """Uma linha por cartão: fatura aberta, a que está para pagar, limite e as
    próximas. Uma consulta só para todos os cartões."""
    today = _today()
    cards = await _user_cards(user_id, db)
    if not cards:
        return []
    grouped = await _entries_by_invoice(user_id, db, today)
    out = []
    for card in cards:
        cycle = billing.cycle_for(card.closing_day, card.due_day)
        open_month = billing.current_invoice_month(today, cycle)
        months = {m for (cid, m) in grouped if cid == card.id}
        months |= {billing.add_months(open_month, i) for i in range(_UPCOMING_MONTHS)}
        invoices = [summarize_invoice(card, m, grouped.get((card.id, m), []), today) for m in sorted(months)]
        used = sum((i["limit_used"] for i in invoices), _ZERO)
        open_key = f"{open_month:%Y-%m}"
        out.append({
            "card_id": card.id,
            "limit_used": used,
            "limit_available": max(_ZERO, card.credit_limit - used) if card.credit_limit is not None else None,
            "best_purchase_day": cycle.closing_day,
            "open_month": open_key,
            "open_invoice": next(i for i in invoices if i["month"] == open_key),
            # A mais antiga ainda por pagar: é a que tem urgência.
            "due_invoice": next((i for i in invoices if i["status"] in ("overdue", "partial", "closed")), None),
            "invoices": [i for i in invoices if i["status"] != "empty"],
            "upcoming": [i for i in invoices if i["month"] >= open_key][:_UPCOMING_MONTHS],
        })
    return out


def parse_month(month: str) -> date:
    try:
        return date(int(month[:4]), int(month[5:7]), 1)
    except ValueError as exc:
        raise ValidationError("Mês inválido") from exc


async def get_invoice(card_id: uuid.UUID, month: date, user_id: uuid.UUID, db: AsyncSession) -> dict:
    card = await finance._validate_card(card_id, user_id, db)
    today = _today()
    items = (await _entries_by_invoice(user_id, db, today, card_id=card_id)).get((card_id, month), [])
    purchases = [i for i in items if i["transaction_type"] != "transfer"]
    by_category: dict = {}
    for item in purchases:
        slot = by_category.setdefault(item["category_id"], {
            "category_id": item["category_id"], "category": item["category_name"] or "Sem categoria",
            "color": item["category_color"], "amount": _ZERO})
        slot["amount"] += _signed(item)
    uploads = (await db.execute(
        select(CardInvoice).where(
            CardInvoice.card_id == card_id, CardInvoice.user_id == user_id,
            CardInvoice.status.in_(("review", "failed", "processing")))
        .order_by(CardInvoice.reference_month.desc())
    )).scalars().all()
    return {
        **summarize_invoice(card, month, items, today),
        "card_id": card_id,
        "entries": sorted(purchases, key=lambda i: (i["transaction_date"], i["id"]), reverse=True),
        "payments": [i for i in items if i["transaction_type"] == "transfer"],
        "by_category": sorted(by_category.values(), key=lambda c: c["amount"], reverse=True),
        "drafts": list(uploads),
    }


async def pay_invoice(
    card_id: uuid.UUID, month: date, user_id: uuid.UUID, db: AsyncSession, *,
    account_id: Optional[uuid.UUID] = None, amount: Optional[Decimal] = None, paid_on: Optional[date] = None,
) -> dict:
    card = await finance._validate_card(card_id, user_id, db)
    if account_id:
        await finance._validate_account(account_id, user_id, db)
    invoice = await get_invoice(card_id, month, user_id, db)
    if invoice["remaining"] <= _ZERO:
        raise ValidationError("Esta fatura não tem valor em aberto")
    value = (amount or invoice["remaining"]).quantize(_CENT)
    if value > invoice["remaining"]:
        raise ValidationError(f"O valor em aberto é R$ {invoice['remaining']}")
    moment = _at_noon(paid_on) if paid_on else datetime.now(timezone.utc)
    if moment.date() > _today():
        raise ValidationError("A data do pagamento não pode ser futura")
    db.add(FinancialTransaction(
        user_id=user_id, transaction_type="transfer", amount=value, amount_brl=value,
        description=f"Fatura {card.name}"[:255], bank_account_id=account_id,
        credit_card_id=card_id, invoice_month=month, transaction_date=moment, due_date=moment,
        is_paid=True, paid_at=moment, source=PAYMENT_SOURCE,
    ))
    if account_id and card.payment_account_id is None:
        card.payment_account_id = account_id  # próxima fatura já vem com a conta certa
    await db.commit()
    await _settle(card, month, user_id, db)
    return await get_invoice(card_id, month, user_id, db)


async def undo_payment(payment_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> dict:
    result = await db.execute(select(FinancialTransaction).where(
        FinancialTransaction.id == payment_id, FinancialTransaction.user_id == user_id,
        FinancialTransaction.source == PAYMENT_SOURCE, FinancialTransaction.deleted_at.is_(None)))
    payment = result.scalar_one_or_none()
    if payment is None or payment.credit_card_id is None:
        raise NotFoundError("Pagamento não encontrado")
    payment.deleted_at = datetime.now(timezone.utc)
    card_id, month = payment.credit_card_id, payment.invoice_month
    await db.commit()
    card = await finance._validate_card(card_id, user_id, db)
    await _settle(card, month, user_id, db)
    return await get_invoice(card_id, month, user_id, db)


async def _settle(card: CreditCard, month: date, user_id: uuid.UUID, db: AsyncSession) -> None:
    """Propaga o estado da fatura para as compras: quitada, todas viram pagas
    (e a assinatura projetada vira linha própria, senão ela voltaria a contar
    como pendente); reaberta, só as que este fluxo marcou voltam atrás."""
    invoice = await get_invoice(card.id, month, user_id, db)
    now = datetime.now(timezone.utc)
    if invoice["remaining"] <= _ZERO and invoice["payments"]:
        for item in invoice["entries"]:
            if item["is_virtual"] and not item["is_paid"]:
                template_id, occurrence = item["id"].split(":")
                await finance.materialize_recurring_occurrence(
                    uuid.UUID(template_id), date.fromisoformat(occurrence), user_id, db)
        paid, condition, stamp = True, FinancialTransaction.is_paid.is_(False), now
    else:
        paid, condition, stamp = False, FinancialTransaction.paid_at.isnot(None), None
    rows = await db.execute(select(FinancialTransaction).where(
        FinancialTransaction.user_id == user_id, FinancialTransaction.credit_card_id == card.id,
        FinancialTransaction.invoice_month == month, FinancialTransaction.deleted_at.is_(None),
        FinancialTransaction.transaction_type != "transfer", condition))
    for row in rows.scalars().all():
        row.is_paid, row.paid_at = paid, stamp
    await db.commit()


async def invoices_to_pay_from(
    account_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession, *, until: date
) -> list[dict]:
    """Faturas em aberto que esta conta costuma pagar, com vencimento até `until`."""
    cards = [c for c in await _user_cards(user_id, db) if c.payment_account_id == account_id]
    if not cards:
        return []
    today = _today()
    grouped = await _entries_by_invoice(user_id, db, today)
    out = []
    for card in cards:
        for (cid, month), items in grouped.items():
            if cid != card.id:
                continue
            invoice = summarize_invoice(card, month, items, today)
            if invoice["remaining"] > _ZERO and invoice["due_date"] <= until:
                out.append({"card_id": card.id, "card_name": card.name, "month": invoice["month"],
                            "due_date": invoice["due_date"], "remaining": invoice["remaining"]})
    return sorted(out, key=lambda i: i["due_date"])


async def partial_payments_by_month(
    user_id: uuid.UUID, db: AsyncSession, *, holder: Optional[str] = None
) -> dict[tuple[uuid.UUID, str], Decimal]:
    """(cartão, mês) -> quanto já foi adiantado de faturas ainda não quitadas.
    Quem projeta o caixa pelas compras pendentes precisa descontar isto."""
    query = select(CreditCard).where(CreditCard.user_id == user_id)
    if holder:
        query = query.where(holder_matches(CreditCard.holder, holder))
    cards = {c.id: c for c in (await db.execute(query)).scalars().all()}
    if not cards:
        return {}
    today = _today()
    out: dict[tuple[uuid.UUID, str], Decimal] = {}
    for (card_id, month), items in (await _entries_by_invoice(user_id, db, today)).items():
        paid = sum((i["amount_brl"] for i in items if i["transaction_type"] == "transfer"), _ZERO)
        if card_id not in cards or paid <= _ZERO:
            continue
        invoice = summarize_invoice(cards[card_id], month, items, today)
        if invoice["remaining"] > _ZERO:
            out[(card_id, invoice["month"])] = paid
    return out
