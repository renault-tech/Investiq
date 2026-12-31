import type { FinanceTransaction } from "./finance-api";

/** Papel do lançamento numa repetição. O primeiro mês de uma recorrência é a
 *  própria série (mexer nele mexe em tudo); os demais são ocorrências. */
export type SeriesRole = "single" | "installment" | "series" | "occurrence";

export function seriesRole(txn: FinanceTransaction): SeriesRole {
  if ((txn.installment_total ?? 0) > 1) return "installment";
  if (txn.is_virtual) return "occurrence";
  if (txn.is_recurring) return "series";
  return txn.is_recurring_occurrence ? "occurrence" : "single";
}

export function displayName(txn: Pick<FinanceTransaction, "description" | "category_name" | "transaction_type">): string {
  return txn.description || txn.category_name || { income: "Receita", expense: "Despesa", transfer: "Transferência" }[txn.transaction_type];
}

export const SOURCE_LABELS: Record<FinanceTransaction["source"], string> = {
  manual: "Digitado",
  import_ofx: "Extrato OFX",
  import_csv: "Extrato CSV",
  card_invoice: "Fatura importada",
  installment: "Parcelamento",
  invoice_payment: "Pagamento de fatura",
  balance_adjustment: "Ajuste de saldo",
};

export type TransactionKind = "all" | "expense" | "income" | "transfer" | "pending";

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Filtro de uma lista já carregada. A busca olha descrição, observação,
 *  categoria, conta e valor ("50,90"). */
export function filterTransactions(
  items: FinanceTransaction[],
  { kind = "all", categoryId = "", search = "" }: { kind?: TransactionKind; categoryId?: string; search?: string }
): FinanceTransaction[] {
  const text = plain(search.trim());
  const digits = text.replace(/^r\$\s*/, "").replace(/\./g, "");
  return items.filter((t) => {
    if (kind === "pending" ? t.is_paid || t.transaction_type === "transfer" : kind !== "all" && t.transaction_type !== kind) return false;
    if (categoryId && t.category_id !== categoryId) return false;
    if (!text) return true;
    const haystack = plain([t.description, t.notes, t.category_name, t.bank_account_name, t.credit_card_name].filter(Boolean).join(" "));
    return haystack.includes(text) || (/^\d+(,\d{1,2})?$/.test(digits) && t.amount.toFixed(2).replace(".", ",").startsWith(digits));
  });
}
