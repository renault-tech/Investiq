import { describe, expect, it } from "vitest";
import { buildCalendar, calendarTotals } from "./finance-calendar";
import type { FinanceTransaction } from "./finance-api";

function txn(partial: Partial<FinanceTransaction>): FinanceTransaction {
  return {
    id: Math.random().toString(36), transaction_type: "expense", amount: 10, currency: "BRL",
    description: "x", notes: null, category_id: null, category_name: null, category_color: null,
    bank_account_id: null, bank_account_name: null, to_bank_account_id: null, to_bank_account_name: null,
    transaction_date: "2026-11-05T12:00:00Z", due_date: "2026-11-05T12:00:00Z", is_paid: false, paid_at: null,
    is_recurring: false, is_recurring_occurrence: false, recurrence_rule: null, installment_no: null,
    installment_total: null, source: "manual", is_virtual: false, tags: [], ...partial,
  } as FinanceTransaction;
}

describe("buildCalendar", () => {
  it("monta semanas de domingo a sábado cobrindo o mês inteiro", () => {
    // Novembro de 2026 começa num domingo e tem 30 dias: 5 semanas.
    const weeks = buildCalendar("2026-11", []);
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toMatchObject({ date: "2026-11-01", inMonth: true });
    expect(weeks[4][6]).toMatchObject({ date: "2026-12-05", inMonth: false });
    // Outubro de 2026 começa numa quinta: a 1ª linha abre com dias de setembro.
    const oct = buildCalendar("2026-10", []);
    expect(oct[0][0]).toMatchObject({ date: "2026-09-27", inMonth: false });
    expect(oct[0][4]).toMatchObject({ date: "2026-10-01", inMonth: true });
  });

  it("agrupa pelo vencimento, não pela data de lançamento, e sem deslocar por fuso", () => {
    const weeks = buildCalendar("2026-11", [
      txn({ transaction_date: "2026-10-28T12:00:00Z", due_date: "2026-11-10T00:00:00Z", amount: 100 }),
    ]);
    const day10 = weeks.flat().find((d) => d.date === "2026-11-10")!;
    expect(day10.items).toHaveLength(1);
    expect(day10.expense).toBe(100);
    expect(weeks.flat().find((d) => d.date === "2026-11-09")!.items).toHaveLength(0);
  });

  it("soma entradas e saídas, separa o pendente e ignora transferência", () => {
    const weeks = buildCalendar("2026-11", [
      txn({ transaction_type: "income", amount: "4600" as unknown as number, is_paid: true }),
      txn({ amount: 1800 }),
      txn({ amount: 50, is_paid: true }),
      txn({ transaction_type: "transfer", amount: 999 }),
    ]);
    const day = weeks.flat().find((d) => d.date === "2026-11-05")!;
    expect(day).toMatchObject({ income: 4600, expense: 1850, pendingIncome: 0, pendingExpense: 1800 });
    expect(day.items).toHaveLength(4);
  });
});

describe("calendarTotals", () => {
  it("conta como atrasada só a despesa pendente com vencimento antes de hoje", () => {
    const weeks = buildCalendar("2026-11", [
      txn({ due_date: "2026-11-03T12:00:00Z", amount: 200 }),
      txn({ due_date: "2026-11-03T12:00:00Z", amount: 70, is_paid: true }),
      txn({ due_date: "2026-11-20T12:00:00Z", amount: 300 }),
      txn({ due_date: "2026-11-25T12:00:00Z", amount: 5000, transaction_type: "income" }),
      txn({ due_date: "2026-12-02T12:00:00Z", amount: 1 }), // dezembro: fora do mês
    ]);
    expect(calendarTotals(weeks, "2026-11-10")).toEqual({
      toReceive: 5000, toPay: 500, received: 0, paid: 70, overdue: 200, overdueCount: 1,
    });
  });
});
