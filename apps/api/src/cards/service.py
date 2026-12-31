"""Card/invoice business logic — CRUD, upload pipeline, review, confirmation."""
import json
import uuid
import logging
from datetime import date, datetime, time, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.cards.billing import add_months
from src.cards.models import CreditCard, CardInvoice, InvoiceItem
from src.cards.parser import parse_invoice_file, InvoiceParseError
from src.cards.ai_extractor import extract_invoice_items, InvoiceExtractionError
from src.finance import categorizer
from src.finance import service as finance_service
from src.finance.models import FinanceCategory, FinancialTransaction
from src.finance.service import ensure_default_categories
from src.shared.exceptions import NotFoundError, ConflictError, ValidationError

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Cards CRUD
# ---------------------------------------------------------------------------

async def list_cards(user_id: uuid.UUID, db: AsyncSession) -> list[CreditCard]:
    result = await db.execute(
        select(CreditCard).where(CreditCard.user_id == user_id).order_by(CreditCard.created_at)
    )
    return list(result.scalars().all())


async def get_card(card_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> CreditCard:
    result = await db.execute(
        select(CreditCard).where(CreditCard.id == card_id, CreditCard.user_id == user_id)
    )
    card = result.scalar_one_or_none()
    if not card:
        raise NotFoundError("Cartão não encontrado")
    return card


async def create_card(user_id: uuid.UUID, data: dict, db: AsyncSession) -> CreditCard:
    if data.get("payment_account_id"):
        await finance_service._validate_account(data["payment_account_id"], user_id, db)
    card = CreditCard(user_id=user_id, **data)
    db.add(card)
    await db.commit()
    await db.refresh(card)
    return card


async def update_card(card_id: uuid.UUID, user_id: uuid.UUID, updates: dict, db: AsyncSession) -> CreditCard:
    card = await get_card(card_id, user_id, db)
    if updates.get("payment_account_id"):
        await finance_service._validate_account(updates["payment_account_id"], user_id, db)
    cycle_before = (card.closing_day, card.due_day)
    for field, value in updates.items():
        # O router só repassa o que veio no corpo: null explícito limpa estes
        # campos (voltar para "sem titular", tirar o limite...); nos outros é
        # ignorado.
        if value is not None or field in _CLEARABLE_FIELDS:
            setattr(card, field, value)
    if (card.closing_day, card.due_day) != cycle_before:
        await _reschedule_open_purchases(card, user_id, db)
    await db.commit()
    await db.refresh(card)
    return card


_CLEARABLE_FIELDS = {"holder", "payment_account_id", "color", "credit_limit", "last4"}


async def _reschedule_open_purchases(card: CreditCard, user_id: uuid.UUID, db: AsyncSession) -> None:
    """Corrigiu o dia de fechamento/vencimento: as compras ainda não pagas
    mudam de fatura junto. Fatura já paga fica como estava."""
    rows = await db.execute(select(FinancialTransaction).where(
        FinancialTransaction.user_id == user_id, FinancialTransaction.credit_card_id == card.id,
        FinancialTransaction.deleted_at.is_(None), FinancialTransaction.is_paid.is_(False),
        FinancialTransaction.transaction_type != "transfer"))
    for txn in rows.scalars().all():
        txn.invoice_month, txn.due_date = finance_service.card_schedule(
            card, txn.transaction_date, (txn.installment_no or 1) - 1)


async def delete_card(card_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> None:
    card = await get_card(card_id, user_id, db)
    await db.delete(card)
    await db.commit()


# ---------------------------------------------------------------------------
# Invoice upload pipeline
# ---------------------------------------------------------------------------

async def process_invoice_upload(
    card_id: uuid.UUID,
    user_id: uuid.UUID,
    reference_month: date,
    file_name: str,
    content: bytes,
    provider,                 # LLMProvider (resolved by the router)
    llm_model: Optional[str],
    db: AsyncSession,
) -> CardInvoice:
    """Parse file → LLM extraction → invoice in 'review' (or 'failed') status."""
    await get_card(card_id, user_id, db)
    reference_month = reference_month.replace(day=1)

    existing = await db.execute(
        select(CardInvoice).where(
            CardInvoice.card_id == card_id,
            CardInvoice.reference_month == reference_month,
        )
    )
    if existing.scalar_one_or_none():
        raise ConflictError("Já existe fatura para este cartão neste mês. Exclua-a antes de reenviar")

    invoice = CardInvoice(
        user_id=user_id,
        card_id=card_id,
        reference_month=reference_month,
        status="processing",
        file_name=file_name[:255] if file_name else None,
    )
    db.add(invoice)
    await db.flush()

    # 1. Parse do arquivo
    try:
        raw_text = parse_invoice_file(file_name, content)
    except InvoiceParseError as exc:
        invoice.status = "failed"
        invoice.error_message = str(exc)
        await db.commit()
        await db.refresh(invoice)
        return invoice
    invoice.raw_text = raw_text

    # 2. Extração via IA com as categorias de despesa do usuário
    await ensure_default_categories(user_id, db)
    cat_result = await db.execute(
        select(FinanceCategory).where(
            FinanceCategory.user_id == user_id,
            FinanceCategory.category_type == "expense",
            FinanceCategory.is_active.is_(True),
        )
    )
    categories = list(cat_result.scalars().all())
    category_by_name = {c.name.casefold(): c for c in categories}

    try:
        extraction = await extract_invoice_items(
            provider, llm_model, raw_text, [c.name for c in categories]
        )
    except InvoiceExtractionError as exc:
        invoice.status = "failed"
        invoice.error_message = str(exc)
        await db.commit()
        await db.refresh(invoice)
        return invoice

    total = Decimal("0")
    for item in extraction.items:
        # Uma regra aprendida do próprio usuário (ele já categorizou esse
        # mesmo estabelecimento antes) é um sinal mais forte do que um
        # palpite fresco da IA — sobrescreve quando existir.
        learned_id = await categorizer.suggest_category(user_id, item.description, db)
        if learned_id:
            suggested_id = learned_id
        else:
            suggested = category_by_name.get((item.suggested_category or "").casefold())
            suggested_id = suggested.id if suggested else None
        db.add(InvoiceItem(
            user_id=user_id,
            invoice_id=invoice.id,
            description=item.description,
            amount=abs(item.amount),
            purchase_date=item.date,
            installment_no=item.installment_no,
            installment_total=item.installment_total,
            suggested_category_id=suggested_id,
            category_id=suggested_id,
        ))
        total += abs(item.amount)

    invoice.status = "review"
    invoice.total_amount = extraction.total or total
    invoice.due_date = extraction.due_date
    await db.flush()
    await _match_existing_purchases(invoice, user_id, db)
    await db.commit()
    await db.refresh(invoice)
    return invoice


def _invoice_month(invoice: CardInvoice) -> date:
    return (invoice.due_date or invoice.reference_month).replace(day=1)


# Entre a compra e o lançamento na fatura o banco costuma levar alguns dias.
_MATCH_WINDOW_DAYS = 5


async def _match_existing_purchases(invoice: CardInvoice, user_id: uuid.UUID, db: AsyncSession) -> None:
    """Conciliação: quem lança as compras na hora e depois importa o PDF teria
    tudo em dobro. Um item com o mesmo valor de uma compra já lançada neste
    cartão (mesma parcela, ou data próxima) aponta para ela em vez de virar
    lançamento novo. Só sugere — a revisão mostra e deixa desfazer."""
    month = _invoice_month(invoice)
    listing = await finance_service.list_transactions(
        user_id, db, credit_card_id=invoice.card_id, transaction_type="expense", per_page=100_000,
        date_from=datetime.combine(add_months(month, -1), time(0), tzinfo=timezone.utc),
        date_to=datetime.combine(add_months(month, 2), time(0), tzinfo=timezone.utc),
    )
    taken = {row for (row,) in (await db.execute(
        select(InvoiceItem.financial_transaction_id).where(
            InvoiceItem.user_id == user_id, InvoiceItem.financial_transaction_id.isnot(None)))).all()}
    candidates = [i for i in listing["items"] if i["is_virtual"] or uuid.UUID(i["id"]) not in taken]
    items = (await db.execute(select(InvoiceItem).where(InvoiceItem.invoice_id == invoice.id))).scalars().all()
    for item in items:
        match = next((c for c in candidates if _is_same_purchase(item, c, month)), None)
        if match is None:
            continue
        candidates.remove(match)
        item.financial_transaction_id = await finance_service._resolve_txn_id(match["id"], user_id, db)
        item.category_id = match["category_id"] or item.category_id


def _is_same_purchase(item: InvoiceItem, candidate: dict, month: date) -> bool:
    if candidate["amount_brl"].quantize(Decimal("0.01")) != item.amount.quantize(Decimal("0.01")):
        return False
    if candidate["is_virtual"]:
        # Assinatura: a data exata varia, mas é a mesma fatura e o mesmo nome.
        return candidate["invoice_month"] == month and _similar(item.description, candidate["description"])
    if (item.installment_total or 1) > 1 or (candidate["installment_total"] or 1) > 1:
        return (item.installment_no, item.installment_total) == (
            candidate["installment_no"], candidate["installment_total"])
    if item.purchase_date is None:
        return candidate["invoice_month"] == month and _similar(item.description, candidate["description"])
    return abs((candidate["transaction_date"].date() - item.purchase_date).days) <= _MATCH_WINDOW_DAYS


def _similar(a: Optional[str], b: Optional[str]) -> bool:
    words_a = {w[:5] for w in categorizer.merchant_key(a or "").split() if len(w) > 2}
    words_b = {w[:5] for w in categorizer.merchant_key(b or "").split() if len(w) > 2}
    return bool(words_a & words_b)


# ---------------------------------------------------------------------------
# Invoices / items
# ---------------------------------------------------------------------------

async def list_invoices(card_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> list[CardInvoice]:
    await get_card(card_id, user_id, db)
    result = await db.execute(
        select(CardInvoice)
        .where(CardInvoice.card_id == card_id, CardInvoice.user_id == user_id)
        .order_by(CardInvoice.reference_month.desc())
    )
    return list(result.scalars().all())


async def get_invoice(invoice_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession, *, with_items: bool = True) -> CardInvoice:
    query = select(CardInvoice).where(
        CardInvoice.id == invoice_id, CardInvoice.user_id == user_id
    )
    if with_items:
        query = query.options(selectinload(CardInvoice.items))
    result = await db.execute(query)
    invoice = result.scalar_one_or_none()
    if not invoice:
        raise NotFoundError("Fatura não encontrada")
    return invoice


async def update_invoice_item(
    invoice_id: uuid.UUID,
    item_id: uuid.UUID,
    user_id: uuid.UUID,
    updates: dict,
    db: AsyncSession,
) -> InvoiceItem:
    invoice = await get_invoice(invoice_id, user_id, db, with_items=False)
    if invoice.status == "confirmed":
        raise ConflictError("Fatura já confirmada: os itens não podem ser editados")
    result = await db.execute(
        select(InvoiceItem).where(
            InvoiceItem.id == item_id,
            InvoiceItem.invoice_id == invoice_id,
            InvoiceItem.user_id == user_id,
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise NotFoundError("Item não encontrado")
    if updates.get("category_id"):
        # A categoria tem que ser do próprio usuário: sem a checagem dava para
        # gravar o id da categoria de outra pessoa, e o nome dela aparecia nos
        # lançamentos depois de confirmar a fatura.
        from src.finance.service import _get_category

        await _get_category(updates["category_id"], user_id, db)
    if updates.pop("matched", None) is False:
        item.financial_transaction_id = None
    for field, value in updates.items():
        setattr(item, field, value)
    await db.commit()
    await db.refresh(item)

    # Trocar a categoria de um item de fatura à mão é a mesma correção
    # deliberada que trocar a de uma transação — mesmo motor de aprendizado.
    if updates.get("category_id") and item.description:
        await categorizer.learn_from_correction(user_id, item.description, item.category_id, db)
        await db.commit()

    return item


async def confirm_invoice(invoice_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> CardInvoice:
    """Create one expense financial_transaction per non-ignored item (single DB txn).

    Idempotent: a second confirm raises ConflictError (409)."""
    invoice = await get_invoice(invoice_id, user_id, db)
    if invoice.status == "confirmed":
        raise ConflictError("Fatura já confirmada")
    if invoice.status != "review":
        raise ValidationError(f"Fatura em status '{invoice.status}' não pode ser confirmada")

    card = await get_card(invoice.card_id, user_id, db)
    # A fatura do banco manda no mês e no vencimento, mais que o ciclo
    # cadastrado no cartão (que pode estar um dia errado).
    month = _invoice_month(invoice)
    due = (
        datetime.combine(invoice.due_date, time(12, 0), tzinfo=timezone.utc)
        if invoice.due_date else finance_service.invoice_due(card, month)
    )
    paid = finance_service._card_purchase_paid(month)
    for item in invoice.items:
        if item.is_ignored:
            continue
        category_id = item.category_id or item.suggested_category_id
        if item.financial_transaction_id:
            existing = await db.get(FinancialTransaction, item.financial_transaction_id)
            if existing and existing.user_id == user_id and existing.deleted_at is None:
                existing.invoice_month, existing.due_date = month, due
                existing.category_id = existing.category_id or category_id
                continue
        txn = FinancialTransaction(
            user_id=user_id,
            category_id=category_id,
            transaction_type="expense",
            amount=item.amount,
            # amount_brl é o que toda agregação de finanças soma; a fatura é
            # sempre em BRL, então a taxa é 1 — mas a coluna precisa vir
            # preenchida, senão o lançamento nasce fora dos totais.
            amount_brl=item.amount,
            description=item.description[:255],
            credit_card_id=card.id,
            invoice_month=month,
            transaction_date=datetime.combine(
                item.purchase_date or invoice.due_date or invoice.reference_month,
                time(12, 0),
                tzinfo=timezone.utc,
            ),
            due_date=due,
            # Fica em aberto até pagar a fatura (que debita a conta). Só mês
            # já encerrado nasce pago, como qualquer histórico.
            is_paid=paid,
            # A fatura já traz a parcela que vence neste mês. Os campos são
            # rótulo — materializar as futuras aqui contaria em dobro quando a
            # próxima fatura chegasse.
            installment_no=item.installment_no,
            installment_total=item.installment_total,
            source="card_invoice",
            tags=json.dumps(["cartão"]),
        )
        db.add(txn)
        await db.flush()
        item.financial_transaction_id = txn.id

    invoice.status = "confirmed"
    await db.commit()
    await db.refresh(invoice)
    return invoice


async def delete_invoice(invoice_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> None:
    invoice = await get_invoice(invoice_id, user_id, db, with_items=False)
    if invoice.status == "confirmed":
        raise ConflictError("Fatura confirmada não pode ser excluída")
    await db.delete(invoice)
    await db.commit()
