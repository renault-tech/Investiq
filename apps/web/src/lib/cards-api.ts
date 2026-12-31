import { apiClient } from "./api-client";
import type { FinanceTransaction } from "./finance-api";
import { coerceNumbers, coerceNumbersInList } from "./coerce";

export interface CreditCard {
  id: string;
  name: string;
  brand: "visa" | "mastercard" | "elo" | "amex" | "other" | null;
  last4: string | null;
  credit_limit: number | null;
  closing_day: number | null;
  due_day: number | null;
  /** Titular do cartão — mesmo rótulo livre de contas e carteiras (null = "Eu"). */
  holder: string | null;
  /** Conta que paga a fatura por padrão. */
  payment_account_id: string | null;
  color: string | null;
  is_active: boolean;
}

export type InvoiceStatus = "processing" | "review" | "confirmed" | "failed";

export interface CardInvoice {
  id: string;
  card_id: string;
  reference_month: string;
  due_date: string | null;
  status: InvoiceStatus;
  total_amount: number | null;
  file_name: string | null;
  error_message: string | null;
  created_at: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  amount: number;
  purchase_date: string | null;
  installment_no: number | null;
  installment_total: number | null;
  suggested_category_id: string | null;
  category_id: string | null;
  financial_transaction_id: string | null;
  is_ignored: boolean;
}

export interface InvoiceDetail extends CardInvoice {
  items: InvoiceItem[];
}

export interface CardInput {
  name: string;
  brand?: CreditCard["brand"];
  last4?: string | null;
  credit_limit?: number | null;
  closing_day?: number;
  due_day?: number;
  /** null limpa o titular (volta para "Eu"); omitido não mexe. */
  holder?: string | null;
  payment_account_id?: string | null;
  color?: string | null;
}

export async function listCards(): Promise<CreditCard[]> {
  const res = await apiClient.get<CreditCard[]>("/cards");
  return coerceNumbersInList(res.data, ["credit_limit"] as const);
}

// ---------------------------------------------------------------------------
// Faturas montadas a partir das compras. Uma fatura é identificada pelo mês em
// que VENCE ("2027-01"), que é como as pessoas a chamam.
// ---------------------------------------------------------------------------

export type BillStatus = "future" | "open" | "closed" | "partial" | "overdue" | "paid" | "empty";

export interface Bill {
  month: string;
  total: number;
  paid: number;
  remaining: number;
  closing_date: string;
  due_date: string;
  count: number;
  status: BillStatus;
}

export interface CardOverview {
  card_id: string;
  limit_used: number;
  limit_available: number | null;
  best_purchase_day: number;
  open_month: string;
  open_invoice: Bill;
  due_invoice: Bill | null;
  invoices: Bill[];
  upcoming: Bill[];
}

export interface BillDetail extends Bill {
  card_id: string;
  entries: FinanceTransaction[];
  payments: FinanceTransaction[];
  by_category: { category_id: string | null; category: string; color: string | null; amount: number }[];
  drafts: CardInvoice[];
}

const BILL_NUMERIC = ["total", "paid", "remaining"] as const;

export async function getCardsOverview(): Promise<CardOverview[]> {
  const res = await apiClient.get<CardOverview[]>("/cards/overview");
  return coerceNumbersInList(res.data, ["limit_used", "limit_available"] as const).map((o) => ({
    ...o,
    open_invoice: coerceNumbers(o.open_invoice, BILL_NUMERIC),
    due_invoice: o.due_invoice && coerceNumbers(o.due_invoice, BILL_NUMERIC),
    invoices: coerceNumbersInList(o.invoices, BILL_NUMERIC),
    upcoming: coerceNumbersInList(o.upcoming, BILL_NUMERIC),
  }));
}

function toBillDetail(data: BillDetail): BillDetail {
  return {
    ...coerceNumbers(data, BILL_NUMERIC),
    entries: coerceNumbersInList(data.entries, ["amount"] as const),
    payments: coerceNumbersInList(data.payments, ["amount"] as const),
    by_category: coerceNumbersInList(data.by_category, ["amount"] as const),
  };
}

export async function getBill(cardId: string, month: string): Promise<BillDetail> {
  const res = await apiClient.get<BillDetail>(`/cards/${cardId}/bills/${month}`);
  return toBillDetail(res.data);
}

export interface PayBillInput {
  /** null = paga por fora do app: não mexe em nenhuma conta. */
  account_id: string | null;
  amount?: number;
  paid_on?: string;
}

export async function payBill(cardId: string, month: string, input: PayBillInput): Promise<BillDetail> {
  const res = await apiClient.post<BillDetail>(`/cards/${cardId}/bills/${month}/pay`, input);
  return toBillDetail(res.data);
}

export async function undoBillPayment(paymentId: string): Promise<BillDetail> {
  const res = await apiClient.delete<BillDetail>(`/cards/payments/${paymentId}`);
  return toBillDetail(res.data);
}

export async function previewPurchase(
  cardId: string,
  purchaseDate: string
): Promise<{ month: string; closing_date: string; due_date: string }> {
  const res = await apiClient.get(`/cards/${cardId}/preview`, { params: { purchase_date: purchaseDate } });
  return res.data;
}

export async function createCard(input: CardInput): Promise<CreditCard> {
  const res = await apiClient.post<CreditCard>("/cards", input);
  return res.data;
}

export async function updateCard(id: string, input: Partial<CardInput>): Promise<CreditCard> {
  const res = await apiClient.patch<CreditCard>(`/cards/${id}`, input);
  return res.data;
}

export async function deleteCard(id: string): Promise<void> {
  await apiClient.delete(`/cards/${id}`);
}

export async function listInvoices(cardId: string): Promise<CardInvoice[]> {
  const res = await apiClient.get<CardInvoice[]>(`/cards/${cardId}/invoices`);
  return res.data;
}

export async function getInvoice(invoiceId: string): Promise<InvoiceDetail> {
  const res = await apiClient.get<InvoiceDetail>(`/cards/invoices/${invoiceId}`);
  return { ...coerceNumbers(res.data, ["total_amount"] as const), items: coerceNumbersInList(res.data.items, ["amount"] as const) };
}

export async function uploadInvoice(
  cardId: string,
  referenceMonth: string, // YYYY-MM-DD
  file: File
): Promise<CardInvoice> {
  const form = new FormData();
  form.append("reference_month", referenceMonth);
  form.append("file", file);
  // Sem header de Content-Type explícito: o axios repassa o FormData intacto
  // e o próprio browser gera "multipart/form-data; boundary=...". Fixar o
  // header aqui (sem boundary) quebra o parse multipart no servidor — a
  // requisição chega sem boundary, o FastAPI não consegue ler `file`/
  // `reference_month` e devolve 422.
  const res = await apiClient.post<CardInvoice>(`/cards/${cardId}/invoices`, form, {
    timeout: 180_000, // extração via LLM pode demorar
  });
  return res.data;
}

/** `matched: false` desfaz a conciliação sugerida com um lançamento existente. */
export type InvoiceItemInput = Partial<Pick<InvoiceItem, "description" | "amount" | "category_id" | "is_ignored">> & {
  matched?: false;
};

export async function updateInvoiceItem(
  invoiceId: string,
  itemId: string,
  input: InvoiceItemInput
): Promise<InvoiceItem> {
  const res = await apiClient.patch<InvoiceItem>(
    `/cards/invoices/${invoiceId}/items/${itemId}`,
    input
  );
  return res.data;
}

export async function confirmInvoice(invoiceId: string): Promise<CardInvoice> {
  const res = await apiClient.post<CardInvoice>(`/cards/invoices/${invoiceId}/confirm`);
  return res.data;
}

export async function deleteInvoice(invoiceId: string): Promise<void> {
  await apiClient.delete(`/cards/invoices/${invoiceId}`);
}

export interface CategoryBreakdownSlice {
  category_id: string | null;
  category: string;
  amount: number;
  /** null = sem histórico com que comparar (a UI mostra "—", não 0%). */
  delta_pct: number | null;
}

export interface InvoiceTrendPoint {
  reference_month: string;
  total_amount: number;
}

export interface InvoiceFinding {
  kind: "duplicate" | "category_spike" | "uncategorized";
  title: string;
  description: string;
  amount: number | null;
}

export interface InvoiceAnalytics {
  invoice_id: string;
  category_breakdown: CategoryBreakdownSlice[];
  trend: InvoiceTrendPoint[];
  avg_amount: number;
  top_items: InvoiceItem[];
  findings: InvoiceFinding[];
}

const BREAKDOWN_NUMERIC = ["amount", "delta_pct"] as const;
const TREND_NUMERIC = ["total_amount"] as const;
const FINDING_NUMERIC = ["amount"] as const;
const TOP_ITEM_NUMERIC = ["amount"] as const;

export async function getInvoiceAnalytics(invoiceId: string): Promise<InvoiceAnalytics> {
  const res = await apiClient.get<InvoiceAnalytics>(`/cards/invoices/${invoiceId}/analytics`);
  // Decimal do Pydantic chega como string: sem coagir aqui, delta_pct.toFixed()
  // derruba o painel em runtime (ver lib/coerce.ts).
  const data = coerceNumbers(res.data, ["avg_amount"] as const);
  return {
    ...data,
    category_breakdown: coerceNumbersInList(data.category_breakdown ?? [], BREAKDOWN_NUMERIC),
    trend: coerceNumbersInList(data.trend ?? [], TREND_NUMERIC),
    findings: coerceNumbersInList(data.findings ?? [], FINDING_NUMERIC),
    top_items: coerceNumbersInList(data.top_items ?? [], TOP_ITEM_NUMERIC),
  };
}
