import type { CategorySummary } from "./finance-api";

export type BudgetGroup = "needs" | "wants" | "savings";

export const BUDGET_GROUPS: { id: BudgetGroup; label: string; target: number; hint: string }[] = [
  { id: "needs", label: "Necessidades", target: 0.5, hint: "moradia, mercado, saúde, transporte" },
  { id: "wants", label: "Desejos", target: 0.3, hint: "lazer, restaurantes, compras" },
  { id: "savings", label: "Guardar", target: 0.2, hint: "o que sobra e o que vai para investir" },
];

export interface RuleSlice { id: BudgetGroup; label: string; hint: string; target: number; goal: number; value: number; pct: number }

/** Regra 50/30/20 sobre a receita do mês. "Guardar" soma o que foi para
 *  categorias de reserva com o que sobrou sem gastar. */
export function budgetRule(income: number, byCategory: CategorySummary[]): { slices: RuleSlice[]; unclassified: number } | null {
  if (income <= 0) return null;
  const sum = (group: BudgetGroup | null) =>
    byCategory.filter((c) => (c.budget_group ?? null) === group).reduce((s, c) => s + c.value, 0);
  const total = byCategory.reduce((s, c) => s + c.value, 0);
  const values = { needs: sum("needs"), wants: sum("wants"), savings: sum("savings") + Math.max(0, income - total) };
  return {
    slices: BUDGET_GROUPS.map((g) => ({ ...g, goal: income * g.target, value: values[g.id], pct: values[g.id] / income })),
    unclassified: sum(null),
  };
}
