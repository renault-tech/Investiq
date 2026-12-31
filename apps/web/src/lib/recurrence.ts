/** Regra de repetição (RRULE) no recorte que o app usa: frequência e fim. */
export type Frequency = "WEEKLY" | "MONTHLY" | "YEARLY";

export interface Recurrence {
  frequency: Frequency;
  /** Último dia em que ainda repete, "AAAA-MM-DD". */
  until: string | null;
}

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  WEEKLY: "Toda semana",
  MONTHLY: "Todo mês",
  YEARLY: "Todo ano",
};

export function parseRecurrence(rule: string | null | undefined): Recurrence | null {
  const frequency = rule?.match(/FREQ=(WEEKLY|MONTHLY|YEARLY)/)?.[1] as Frequency | undefined;
  if (!frequency) return null;
  const until = rule?.match(/UNTIL=(\d{4})(\d{2})(\d{2})/);
  return { frequency, until: until ? `${until[1]}-${until[2]}-${until[3]}` : null };
}

export function buildRecurrence({ frequency, until }: Recurrence): string {
  return `FREQ=${frequency}${until ? `;UNTIL=${until.replaceAll("-", "")}T235959Z` : ""}`;
}
