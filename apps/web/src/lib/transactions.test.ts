import { describe, expect, it } from "vitest";
import { filterTransactions, seriesRole } from "./transactions";
import type { FinanceTransaction } from "./finance-api";

const txn = (over: Partial<FinanceTransaction>) => ({
  id: "x", transaction_type: "expense", amount: 10, is_paid: true, description: null, notes: null, category_id: null, category_name: null,
  bank_account_name: null, credit_card_name: null, installment_total: null, is_virtual: false, is_recurring: false, is_recurring_occurrence: false, ...over,
}) as FinanceTransaction;

describe("filterTransactions", () => {
  const items = [
    txn({ id: "a", description: "Farmácia São João", amount: 50.9, category_name: "Saúde", category_id: "s" }),
    txn({ id: "b", description: "Aluguel", amount: 2000, is_paid: false }),
    txn({ id: "c", transaction_type: "income", amount: 5000, description: "Salário" }),
    txn({ id: "d", transaction_type: "transfer", amount: 300, is_paid: false }),
  ];
  const ids = (f: Parameters<typeof filterTransactions>[1]) => filterTransactions(items, f).map((t) => t.id);

  it("ignora acento e procura na categoria e no valor", () => {
    expect(ids({ search: "farmacia" })).toEqual(["a"]);
    expect(ids({ search: "saude" })).toEqual(["a"]);
    expect(ids({ search: "50,9" })).toEqual(["a"]);
    expect(ids({ search: "R$ 2.000" })).toEqual(["b"]);
  });

  it("pendente não inclui transferência", () => {
    expect(ids({ kind: "pending" })).toEqual(["b"]);
    expect(ids({ kind: "income" })).toEqual(["c"]);
    expect(ids({ categoryId: "s" })).toEqual(["a"]);
  });
});

describe("seriesRole", () => {
  it("o primeiro mês da recorrência é a série; os outros são ocorrências", () => {
    expect(seriesRole(txn({}))).toBe("single");
    expect(seriesRole(txn({ installment_total: 3 }))).toBe("installment");
    expect(seriesRole(txn({ is_recurring: true, is_recurring_occurrence: true }))).toBe("series");
    expect(seriesRole(txn({ is_virtual: true, is_recurring: true, is_recurring_occurrence: true }))).toBe("occurrence");
  });
});
