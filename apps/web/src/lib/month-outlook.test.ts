import { describe, expect, it } from "vitest";
import { monthOutlook } from "./month-outlook";
import type { FinanceTransaction } from "./finance-api";

const txn = (over: Partial<FinanceTransaction>) =>
  ({ transaction_type: "expense", amount: 0, is_paid: true, is_recurring_occurrence: false, installment_total: null, credit_card_id: null, ...over }) as FinanceTransaction;

describe("monthOutlook", () => {
  const rent = txn({ amount: 2000, is_recurring_occurrence: true });
  const plan = txn({ amount: 100, is_recurring_occurrence: true, is_paid: false });
  const market = txn({ amount: 300 });

  it("não multiplica conta fixa pelo ritmo", () => {
    // Dia 10 de 31: 300 soltos = 30/dia, faltam 21 dias.
    const r = monthOutlook([rent, plan, market], "2027-01", "2027-01-10");
    expect(r).toMatchObject({ phase: "current", paid: 2300, pending: 100, pacePerDay: 30, daysLeft: 21 });
    expect(r.projected).toBe(2300 + 100 + 30 * 21);
  });

  it("compra no cartão pesa pela fatura, não pelo ritmo", () => {
    const r = monthOutlook([txn({ amount: 500, credit_card_id: "c", is_paid: false })], "2027-01", "2027-01-10");
    expect(r).toMatchObject({ pending: 500, pacePerDay: 0, projected: 500 });
  });

  it("mês fechado não projeta e mês futuro só soma o conhecido", () => {
    expect(monthOutlook([rent, market], "2026-12", "2027-01-10")).toMatchObject({ phase: "past", projected: 2300, daysLeft: 0 });
    expect(monthOutlook([plan], "2027-02", "2027-01-10")).toMatchObject({ phase: "future", projected: 100, pacePerDay: 0 });
  });

  it("receita e transferência não viram despesa", () => {
    const r = monthOutlook([txn({ transaction_type: "income", amount: 50 }), txn({ transaction_type: "transfer", amount: 999 })], "2027-01", "2027-01-10");
    expect(r).toMatchObject({ income: 50, paid: 0, projected: 0 });
  });
});
