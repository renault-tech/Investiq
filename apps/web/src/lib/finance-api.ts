import { apiClient } from "./api-client";
import { coerceNumbers, coerceNumbersInList } from "./coerce";

export interface FinanceCategory {
  id: string;
  name: string;
  category_type: "income" | "expense";
  color: string | null;
  icon: string | null;
  /** Lugar na regra 50/30/20; null = fora dela. */
  budget_group: "needs" | "wants" | "savings" | null;
  is_active: boolean;
}

export interface FinanceTransaction {
  id: string; // UUID ou "{uuid}:{date}" para ocorrência virtual
  transaction_type: "income" | "expense" | "transfer";
  amount: number;
  currency: string;
  description: string | null;
  notes: string | null;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
  bank_account_id: string | null;
  bank_account_name: string | null;
  to_bank_account_id: string | null;
  to_bank_account_name: string | null;
  credit_card_id: string | null;
  credit_card_name: string | null;
  /** Mês de vencimento da fatura em que a compra entrou. */
  invoice_month: string | null;
  transaction_date: string;
  due_date: string;
  /** O dia em que aparece na lista: o da compra no cartão (parcela a parcela), o do vencimento no resto. */
  day: string;
  is_paid: boolean;
  paid_at: string | null;
  is_recurring: boolean;
  is_recurring_occurrence: boolean;
  recurrence_rule: string | null;
  installment_no: number | null;
  installment_total: number | null;
  source: TransactionSource;
  is_virtual: boolean;
  tags: string[];
}

/** De onde o lançamento veio. "manual" é digitado à mão e aparece marcado
 * como tal na tabela — importado e vindo de fatura têm outra procedência. */
export type TransactionSource =
  | "manual"
  | "import_ofx"
  | "import_csv"
  | "card_invoice"
  | "installment"
  | "invoice_payment"
  | "balance_adjustment";

export interface TransactionList {
  items: FinanceTransaction[];
  total: number;
  /** Somas do filtro inteiro, não só da página. */
  income_total: number;
  expense_total: number;
  page: number;
  per_page: number;
}

export interface TransactionFilters {
  paid?: boolean;
  order?: "asc" | "desc";
  /** O período vale para o vencimento (padrão) ou para o dia em que aconteceu. */
  by?: "due" | "day";
  date_from?: string;
  date_to?: string;
  category_id?: string;
  transaction_type?: "income" | "expense" | "transfer";
  search?: string;
  account_id?: string;
  credit_card_id?: string;
  holder?: string;
  page?: number;
  per_page?: number;
}

export interface CategorySummary {
  category_id: string | null;
  category_name: string;
  category_color: string | null;
  budget_group?: FinanceCategory["budget_group"];
  value: number;
  pct: number;
}

export interface MonthlyFlowPoint {
  month: string;
  income: number;
  expense: number;
}

export interface FinanceSummary {
  month: string;
  income: number;
  expense: number;
  net: number;
  income_prev_pct: number | null;
  expense_prev_pct: number | null;
  by_category: CategorySummary[];
  monthly_series: MonthlyFlowPoint[];
}

export interface CreateTransactionInput {
  transaction_type: "income" | "expense" | "transfer";
  amount: number;
  description?: string;
  notes?: string;
  category_id?: string;
  bank_account_id?: string;
  to_bank_account_id?: string;
  /** Compra no cartão: entra na fatura do ciclo, não sai da conta agora. */
  credit_card_id?: string;
  transaction_date: string;
  /** Vencimento, se diferente da data de lançamento. Ausente = pago no ato. */
  due_date?: string;
  recurrence_rule?: string;
  /** >1 materializa N parcelas mensais; `amount` é o total da compra. */
  installments?: number;
  /** Ausente = decide pela data. Ignorado em compra no cartão. */
  is_paid?: boolean;
  tags?: string[];
}

export async function listCategories(): Promise<FinanceCategory[]> {
  const res = await apiClient.get<FinanceCategory[]>("/finance/categories");
  return res.data;
}

export async function createCategory(input: {
  name: string;
  category_type: "income" | "expense";
  color?: string;
  icon?: string;
  budget_group?: FinanceCategory["budget_group"];
}): Promise<FinanceCategory> {
  const res = await apiClient.post<FinanceCategory>("/finance/categories", input);
  return res.data;
}

export async function updateCategory(
  id: string,
  input: Partial<Pick<FinanceCategory, "name" | "color" | "icon" | "is_active" | "budget_group">>
): Promise<FinanceCategory> {
  const res = await apiClient.patch<FinanceCategory>(`/finance/categories/${id}`, input);
  return res.data;
}

export async function deleteCategory(id: string): Promise<void> {
  await apiClient.delete(`/finance/categories/${id}`);
}

export async function listTransactions(filters: TransactionFilters): Promise<TransactionList> {
  const res = await apiClient.get<TransactionList>("/finance/transactions", { params: filters });
  return {
    ...res.data,
    items: coerceNumbersInList(res.data.items ?? [], ["amount"] as const),
    income_total: Number(res.data.income_total ?? 0),
    expense_total: Number(res.data.expense_total ?? 0),
  };
}

export async function createTransaction(input: CreateTransactionInput): Promise<FinanceTransaction> {
  const res = await apiClient.post<FinanceTransaction>("/finance/transactions", input);
  return res.data;
}

/** null limpa o campo; ausente não mexe. */
export type UpdateTransactionInput = {
  [K in keyof Omit<CreateTransactionInput, "installments">]?: CreateTransactionInput[K] | null;
} & { invoice_month?: string };

/** `scope` vale para recorrências: só este mês, ou deste em diante. */
export async function updateTransaction(
  id: string,
  input: UpdateTransactionInput,
  scope: "one" | "future" = "one"
): Promise<FinanceTransaction> {
  const res = await apiClient.patch<FinanceTransaction>(`/finance/transactions/${id}`, input, { params: { scope } });
  return res.data;
}

/** Confirma que um lançamento (ou uma ocorrência recorrente daquele mês)
 * de fato aconteceu — o "check" da linha. Aceita o id de uma ocorrência
 * virtual ("{uuid}:{data}"): o backend materializa antes de marcar. */
export async function payTransaction(id: string): Promise<FinanceTransaction> {
  const res = await apiClient.post<FinanceTransaction>(`/finance/transactions/${id}/pay`);
  return res.data;
}

/** Desfaz uma confirmação feita por engano. */
export async function unpayTransaction(id: string): Promise<FinanceTransaction> {
  const res = await apiClient.post<FinanceTransaction>(`/finance/transactions/${id}/unpay`);
  return res.data;
}

/** `scope` só importa para parcelamentos: apagar uma parcela, esta e as
 * seguintes, ou a série inteira. */
export async function deleteTransaction(
  id: string,
  scope: "one" | "future" | "all" = "one"
): Promise<void> {
  await apiClient.delete(`/finance/transactions/${id}`, { params: { scope } });
}

export async function restoreTransaction(id: string): Promise<void> {
  await apiClient.post(`/finance/transactions/${id}/restore`);
}

export async function getFinanceSummary(
  month: string,
  scope?: { accountId?: string | null; holder?: string | null }
): Promise<FinanceSummary> {
  const res = await apiClient.get<FinanceSummary>("/finance/summary", {
    params: { month, account_id: scope?.accountId || undefined, holder: scope?.holder || undefined },
  });
  const data = coerceNumbers(res.data, ["income", "expense", "net", "income_prev_pct", "expense_prev_pct"] as const);
  return {
    ...data,
    by_category: coerceNumbersInList(data.by_category ?? [], ["value", "pct"] as const),
    monthly_series: coerceNumbersInList(data.monthly_series ?? [], ["income", "expense"] as const),
  };
}
