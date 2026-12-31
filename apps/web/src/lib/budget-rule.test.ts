import { describe, expect, it } from "vitest";
import { budgetRule } from "./budget-rule";
import type { CategorySummary } from "./finance-api";

const cat = (value: number, budget_group: CategorySummary["budget_group"]) =>
  ({ category_id: String(value), category_name: "x", category_color: null, value, pct: 0, budget_group }) as CategorySummary;

describe("budgetRule", () => {
  it("soma o que sobrou em Guardar", () => {
    const r = budgetRule(10_000, [cat(4000, "needs"), cat(2500, "wants"), cat(1000, "savings"), cat(500, null)])!;
    expect(r.slices.map((s) => [s.id, s.value, s.goal])).toEqual([["needs", 4000, 5000], ["wants", 2500, 3000], ["savings", 3000, 2000]]);
    expect(r.unclassified).toBe(500);
  });

  it("gastar mais do que ganha não deixa Guardar negativo", () => {
    expect(budgetRule(1000, [cat(1500, "needs")])!.slices[2].value).toBe(0);
  });

  it("sem receita não há regra a aplicar", () => {
    expect(budgetRule(0, [cat(10, "needs")])).toBeNull();
  });
});
