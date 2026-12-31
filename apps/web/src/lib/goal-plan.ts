import type { Goal } from "./goals-api";
import { todayISO } from "./dates";

export const remainingOf = (g: Goal) => Math.max(0, g.target_amount - g.current_amount);

/** Meses cheios até a data, no mínimo 1 enquanto ela não passou. */
export function monthsLeft(targetDate: string, today = todayISO()): number {
  if (targetDate < today) return 0;
  const [y, m, d] = targetDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return Math.max(1, (y - ty) * 12 + (m - tm) - (d < td ? 1 : 0));
}

/** Quanto guardar por mês para chegar no prazo. `null` sem prazo, vencida ou
 *  já concluída. */
export function monthlyNeeded(goal: Goal, today = todayISO()): number | null {
  if (!goal.target_date || goal.is_complete) return null;
  const months = monthsLeft(goal.target_date.slice(0, 10), today);
  return months === 0 ? null : remainingOf(goal) / months;
}

const monthly = (annual: number) => Math.pow(1 + annual, 1 / 12) - 1;

/** Patrimônio no fim de cada ano, com aporte no fim do mês. */
export function project(start: number, contribution: number, annualRate: number, years: number): number[] {
  const rate = monthly(annualRate);
  const out = [start];
  let balance = start;
  for (let m = 1; m <= years * 12; m++) {
    balance = balance * (1 + rate) + contribution;
    if (m % 12 === 0) out.push(balance);
  }
  return out;
}

/** Meses até o alvo; `null` se não chega em 60 anos. */
export function monthsToReach(start: number, contribution: number, annualRate: number, target: number): number | null {
  const rate = monthly(annualRate);
  let balance = start;
  for (let m = 0; m <= 720; m++) {
    if (balance >= target) return m;
    balance = balance * (1 + rate) + contribution;
  }
  return null;
}

export function durationText(months: number): string {
  if (months === 0) return "agora";
  const y = Math.floor(months / 12), m = months % 12;
  const years = y ? `${y} ${y === 1 ? "ano" : "anos"}` : "";
  const rest = m ? `${m} ${m === 1 ? "mês" : "meses"}` : "";
  return [years, rest].filter(Boolean).join(" e ");
}
