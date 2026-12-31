import { describe, expect, it } from "vitest";
import { spendingPace } from "./spending-pace";
import type { FinanceTransaction } from "./finance-api";

const spend = (date: string, amount: number, type = "expense") => ({ due_date: `${date}T12:00:00Z`, amount, transaction_type: type }) as FinanceTransaction;

describe("spendingPace", () => {
  const now = [spend("2027-02-01", 100), spend("2027-02-10", 50), spend("2027-02-20", 30), spend("2027-02-05", 999, "income")];
  const prev = [spend("2027-01-31", 70)];

  it("separa o que já aconteceu do que está marcado para vencer", () => {
    const r = spendingPace(now, prev, "2027-02", "2027-02-10");
    expect(r).toHaveLength(31);
    expect(r[0]).toEqual({ day: 1, current: 100, ahead: null, previous: 0 });
    expect(r[9]).toEqual({ day: 10, current: 150, ahead: 150, previous: 0 });
    expect(r[19]).toMatchObject({ current: null, ahead: 180 });
    expect(r[30]).toEqual({ day: 31, current: null, ahead: null, previous: 70 });
  });

  it("mês fechado não tem linha futura; mês futuro só tem ela", () => {
    expect(spendingPace(now, prev, "2027-02", "2027-03-02").every((p) => p.ahead === null)).toBe(true);
    expect(spendingPace(now, prev, "2027-02", "2027-01-15").every((p) => p.current === null)).toBe(true);
  });
});
