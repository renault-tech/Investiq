import type { DarfItem } from "./taxes-api";

export interface Darf {
  month: string;
  code: string;
  dueDate: string;
  amount: number;
  /** De onde veio cada parte, para conferência. */
  parts: { label: string; amount: number }[];
}

/** Abaixo disso a Receita não aceita o pagamento: soma no mês seguinte. */
export const DARF_MINIMUM = 10;
const LABEL = { stock_br: "Ações", fii: "FIIs" } as const;

/** Um DARF por mês e código: ações e FIIs saem na mesma guia. */
export function buildDarfs(items: DarfItem[]): { darfs: Darf[]; carried: number } {
  const byMonth = new Map<string, DarfItem[]>();
  for (const i of [...items].sort((a, b) => a.month.localeCompare(b.month))) byMonth.set(i.month, [...(byMonth.get(i.month) ?? []), i]);
  const darfs: Darf[] = [];
  let carried = 0;
  for (const [month, group] of byMonth) {
    const parts: Darf["parts"] = group.map((i) => ({ label: LABEL[i.asset_class], amount: i.valor }));
    if (carried > 0) parts.push({ label: "De meses anteriores", amount: carried });
    const amount = parts.reduce((s, p) => s + p.amount, 0);
    if (amount < DARF_MINIMUM) { carried = amount; continue; }
    darfs.push({ month, code: group[0].codigo_receita, dueDate: group[0].vencimento, amount, parts });
    carried = 0;
  }
  return { darfs, carried };
}
