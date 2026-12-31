import type { FinanceTransaction } from "./finance-api";

export interface PacePoint { day: number; current: number | null; ahead: number | null; previous: number | null }

function byDay(items: FinanceTransaction[], days: number): number[] {
  const totals = new Array<number>(days).fill(0);
  for (const t of items) if (t.transaction_type === "expense") totals[Math.min(days, Number(t.due_date.slice(8, 10))) - 1] += t.amount;
  let sum = 0;
  return totals.map((v) => (sum += v));
}

/** Despesas acumuladas dia a dia, este mês e o anterior. Depois de hoje a linha
 *  segue separada (`ahead`): é o que já está marcado para vencer. */
export function spendingPace(current: FinanceTransaction[], previous: FinanceTransaction[], month: string, today: string): PacePoint[] {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const prevDays = new Date(y, m - 1, 0).getDate();
  const now = byDay(current, days);
  const before = byDay(previous, prevDays);
  const thisMonth = today.slice(0, 7);
  const cut = month < thisMonth ? days : month > thisMonth ? 0 : Number(today.slice(8, 10));
  return Array.from({ length: Math.max(days, prevDays) }, (_, i) => ({
    day: i + 1,
    current: i < cut && i < days ? now[i] : null,
    ahead: i >= cut - 1 && i < days && cut < days ? now[i] : null,
    previous: i < prevDays ? before[i] : null,
  }));
}
