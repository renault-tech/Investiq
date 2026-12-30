"""Credit card / invoice Pydantic schemas."""
import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import Field, field_validator

from src.finance.schemas import TransactionResponse
from src.shared.schema_base import AppModel as BaseModel


class CardCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    brand: Optional[Literal["visa", "mastercard", "elo", "amex", "other"]] = None
    last4: Optional[str] = Field(None, pattern=r"^\d{4}$")
    credit_limit: Optional[Decimal] = Field(None, gt=0)
    closing_day: Optional[int] = Field(None, ge=1, le=31)
    due_day: Optional[int] = Field(None, ge=1, le=31)
    holder: Optional[str] = Field(None, max_length=80)
    payment_account_id: Optional[uuid.UUID] = None
    color: Optional[str] = Field(None, pattern=r"^#[0-9A-Fa-f]{6}$")

    @field_validator("holder")
    @classmethod
    def _blank_holder_is_none(cls, v: Optional[str]) -> Optional[str]:
        return (v or "").strip() or None


class CardUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    brand: Optional[Literal["visa", "mastercard", "elo", "amex", "other"]] = None
    last4: Optional[str] = Field(None, pattern=r"^\d{4}$")
    credit_limit: Optional[Decimal] = Field(None, gt=0)
    closing_day: Optional[int] = Field(None, ge=1, le=31)
    due_day: Optional[int] = Field(None, ge=1, le=31)
    # Presente com null = voltar para "sem titular" (o router só repassa o que
    # veio no corpo, via exclude_unset).
    holder: Optional[str] = Field(None, max_length=80)
    payment_account_id: Optional[uuid.UUID] = None
    color: Optional[str] = Field(None, pattern=r"^#[0-9A-Fa-f]{6}$")
    is_active: Optional[bool] = None

    @field_validator("holder")
    @classmethod
    def _blank_holder_is_none(cls, v: Optional[str]) -> Optional[str]:
        return (v or "").strip() or None


class CardResponse(BaseModel):
    id: uuid.UUID
    name: str
    brand: Optional[str]
    last4: Optional[str]
    credit_limit: Optional[Decimal]
    closing_day: Optional[int]
    due_day: Optional[int]
    holder: Optional[str] = None
    payment_account_id: Optional[uuid.UUID] = None
    color: Optional[str] = None
    is_active: bool

    model_config = {"from_attributes": True}


class InvoiceItemResponse(BaseModel):
    id: uuid.UUID
    description: str
    amount: Decimal
    purchase_date: Optional[date]
    installment_no: Optional[int]
    installment_total: Optional[int]
    suggested_category_id: Optional[uuid.UUID]
    category_id: Optional[uuid.UUID]
    financial_transaction_id: Optional[uuid.UUID]
    is_ignored: bool

    model_config = {"from_attributes": True}


class InvoiceItemUpdate(BaseModel):
    description: Optional[str] = Field(None, min_length=1, max_length=255)
    amount: Optional[Decimal] = Field(None, gt=0)
    purchase_date: Optional[date] = None
    category_id: Optional[uuid.UUID] = None
    is_ignored: Optional[bool] = None
    # False desfaz a conciliação sugerida: o item vira um lançamento novo.
    matched: Optional[Literal[False]] = None


class InvoiceResponse(BaseModel):
    id: uuid.UUID
    card_id: uuid.UUID
    reference_month: date
    due_date: Optional[date]
    status: str
    total_amount: Optional[Decimal]
    file_name: Optional[str]
    error_message: Optional[str]
    created_at: datetime

    model_config = {"from_attributes": True}


class InvoiceDetailResponse(InvoiceResponse):
    items: list[InvoiceItemResponse]


class CategoryBreakdownSlice(BaseModel):
    category_id: Optional[uuid.UUID]
    category: str
    amount: Decimal
    delta_pct: Optional[Decimal] = None  # None = sem histórico suficiente pra comparar


class InvoiceTrendPoint(BaseModel):
    reference_month: date
    total_amount: Decimal


class InvoiceFinding(BaseModel):
    kind: Literal["duplicate", "category_spike", "uncategorized"]
    title: str
    description: str
    amount: Optional[Decimal] = None


class InvoiceAnalyticsResponse(BaseModel):
    invoice_id: uuid.UUID
    category_breakdown: list[CategoryBreakdownSlice]
    trend: list[InvoiceTrendPoint]
    avg_amount: Decimal
    top_items: list[InvoiceItemResponse]
    findings: list[InvoiceFinding]


# ---------------------------------------------------------------------------
# Faturas montadas a partir das compras (cards/ledger.py)
# ---------------------------------------------------------------------------

InvoiceStatus = Literal["future", "open", "closed", "partial", "overdue", "paid", "empty"]


class BillSummary(BaseModel):
    month: str                 # "2027-01": mês de VENCIMENTO
    total: Decimal
    paid: Decimal
    remaining: Decimal
    closing_date: date
    due_date: date
    count: int
    status: InvoiceStatus


class CardOverview(BaseModel):
    card_id: uuid.UUID
    limit_used: Decimal
    limit_available: Optional[Decimal]
    best_purchase_day: int
    open_month: str
    open_invoice: BillSummary
    due_invoice: Optional[BillSummary]
    invoices: list[BillSummary]
    upcoming: list[BillSummary]


class BillCategory(BaseModel):
    category_id: Optional[uuid.UUID]
    category: str
    color: Optional[str]
    amount: Decimal


class BillDetail(BillSummary):
    card_id: uuid.UUID
    entries: list[TransactionResponse]
    payments: list[TransactionResponse]
    by_category: list[BillCategory]
    drafts: list[InvoiceResponse]


class PayBillRequest(BaseModel):
    account_id: Optional[uuid.UUID] = None   # None = paga por fora do app
    amount: Optional[Decimal] = Field(None, gt=0)
    paid_on: Optional[date] = None


class PurchasePreview(BaseModel):
    month: str
    closing_date: date
    due_date: date
