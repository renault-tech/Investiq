import { apiClient } from "./api-client";
import { coerceNumbers, coerceNumbersInList } from "./coerce";
import type { FinanceTransaction } from "./finance-api";

export type AccountType = "checking" | "savings" | "cash" | "investment" | "other";

export interface Account {
  id: string;
  name: string;
  account_type: AccountType;
  institution: string | null;
  /** Rótulo livre do titular ("Eu", "Minha mãe"). É o que permite administrar
   * a conta de outra pessoa: agrupa e filtra, não isola. */
  holder: string | null;
  opening_balance: number;
  /** Derivado no servidor a partir dos lançamentos até agora — nunca guardado. */
  balance: number;
  currency: string;
  color: string | null;
  icon: string | null;
  include_in_total: boolean;
  portfolio_id: string | null;
  is_active: boolean;
}

export interface AccountInput {
  name: string;
  account_type?: AccountType;
  /** null limpa o campo na edição. */
  institution?: string | null;
  holder?: string | null;
  opening_balance?: number;
  currency?: string;
  color?: string;
  icon?: string;
  include_in_total?: boolean;
  portfolio_id?: string;
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  cash: "Dinheiro",
  investment: "Investimentos",
  other: "Outra",
};

export async function listAccounts(): Promise<Account[]> {
  const res = await apiClient.get<Account[]>("/finance/accounts");
  return coerceNumbersInList(res.data, ["opening_balance", "balance"] as const);
}

export async function createAccount(input: AccountInput): Promise<Account> {
  const res = await apiClient.post<Account>("/finance/accounts", input);
  return res.data;
}

export async function updateAccount(id: string, input: Partial<AccountInput>): Promise<Account> {
  const res = await apiClient.patch<Account>(`/finance/accounts/${id}`, input);
  return res.data;
}

/** Arquiva (is_active=false) — as transações históricas continuam apontando
 * para a conta, então apagar de verdade não é uma opção. */
export async function archiveAccount(id: string): Promise<void> {
  await apiClient.delete(`/finance/accounts/${id}`);
}

/** Movimento já realizado: `effect` é com sinal, do ponto de vista da conta. */
export interface StatementEntry extends FinanceTransaction {
  moved_at: string;
  effect: number;
  balance_after: number;
}

export interface PendingEntry extends FinanceTransaction {
  effect: number;
}

export interface AccountStatement {
  account: Account;
  month: string;
  opening_balance: number;
  closing_balance: number;
  income: number;
  expense: number;
  entries: StatementEntry[];
  pending: PendingEntry[];
  invoices: { card_id: string; card_name: string; month: string; due_date: string; remaining: number }[];
  projected_balance: number;
  history: { month: string; balance: number }[];
}

export async function getAccountStatement(id: string, month: string): Promise<AccountStatement> {
  const res = await apiClient.get<AccountStatement>(`/finance/accounts/${id}/statement`, { params: { month } });
  const data = coerceNumbers(res.data, ["opening_balance", "closing_balance", "income", "expense", "projected_balance"] as const);
  return {
    ...data,
    account: coerceNumbers(data.account, ["opening_balance", "balance"] as const),
    entries: coerceNumbersInList(data.entries, ["amount", "effect", "balance_after"] as const),
    pending: coerceNumbersInList(data.pending, ["amount", "effect"] as const),
    invoices: coerceNumbersInList(data.invoices, ["remaining"] as const),
    history: coerceNumbersInList(data.history, ["balance"] as const),
  };
}

/** Informa o saldo que o banco mostra; o servidor lança a diferença. */
export async function adjustAccountBalance(id: string, balance: number): Promise<Account> {
  const res = await apiClient.post<Account>(`/finance/accounts/${id}/adjust`, { balance });
  return res.data;
}
