import { describe, expect, it } from "vitest";
import { buildInsights } from "./insights";
import type { Analytics } from "./analytics-api";
import type { ActionCenter } from "./actions-api";

const text = (parts: { text: string }[]) => parts.map((p) => p.text).join("").replace(/ /g, " ");

function analytics(partial: Partial<Analytics>): Analytics {
  return { months: [], burn_rate: 0, savings_series: [], runway_months: null, category_trends: [], category_matrix: [], ...partial };
}

describe("buildInsights", () => {
  it("sem dados não inventa nada", () => {
    expect(buildInsights(undefined, undefined)).toEqual([]);
    expect(buildInsights(analytics({}), { items: [], total_amount: 0 })).toEqual([]);
  });

  it("conta vencida vem primeiro e leva ao calendário", () => {
    const actions: ActionCenter = {
      total_amount: 0,
      items: [
        { id: "1", kind: "bill_overdue", title: "Luz", description: "", amount: 200, due_date: null, href: "" },
        { id: "2", kind: "bill_overdue", title: "Água", description: "", amount: "80" as unknown as number, due_date: null, href: "" },
        { id: "3", kind: "bill_due", title: "Net", description: "", amount: 100, due_date: null, href: "" },
      ],
    };
    const [first] = buildInsights(analytics({ runway_months: 8 }), actions);
    expect(first.key).toBe("overdue");
    expect(first.href).toBe("/finances/calendario");
    expect(text(first.parts)).toBe("2 contas vencidas sem pagar somam R$ 280.");
    expect(first.parts.some((p) => p.money)).toBe(true);
  });

  it("ignora variação pequena e categoria de valor irrisório", () => {
    const out = buildInsights(analytics({
      category_trends: [
        { category_id: "a", category_name: "Café", category_color: null, current_amount: 40, baseline_median: 10, pct_change: 3, direction: "up" },
        { category_id: "b", category_name: "Mercado", category_color: null, current_amount: 1050, baseline_median: 1000, pct_change: 0.05, direction: "up" },
      ],
    }), undefined);
    expect(out).toEqual([]);
  });

  it("destaca a categoria que mais subiu em reais, e a que mais caiu", () => {
    const out = buildInsights(analytics({
      category_trends: [
        { category_id: "a", category_name: "Lazer", category_color: null, current_amount: 300, baseline_median: 150, pct_change: 1, direction: "up" },
        { category_id: "b", category_name: "Alimentação", category_color: null, current_amount: 1600, baseline_median: 1200, pct_change: 0.333, direction: "up" },
        { category_id: "c", category_name: "Transporte", category_color: null, current_amount: 300, baseline_median: 500, pct_change: -0.4, direction: "down" },
      ],
    }), undefined);
    expect(out.map((i) => i.key)).toEqual(["up-Alimentação", "down-Transporte"]);
    expect(text(out[0].parts)).toBe("Alimentação está 33% acima do seu normal: R$ 1.600 contra R$ 1.200 de costume.");
    expect(out[1].tone).toBe("positive");
  });

  it("categoria sem nenhum gasto não vira \"100% abaixo\"", () => {
    const out = buildInsights(analytics({
      category_trends: [{ category_id: "a", category_name: "Lazer", category_color: null, current_amount: 0, baseline_median: 230, pct_change: -1, direction: "down" }],
    }), undefined);
    expect(text(out[0].parts)).toBe("Nada em Lazer este mês. O costume é R$ 230.");
  });

  it("taxa de poupança usa o último mês que tem receita", () => {
    const out = buildInsights(analytics({
      savings_series: [
        { month: "2026-10", income: 5000, expense: 3500, savings_rate: 0.3 },
        { month: "2026-11", income: 0, expense: 200, savings_rate: null },
      ],
    }), undefined);
    expect(out).toHaveLength(1);
    expect(text(out[0].parts)).toBe("Em outubro sobrou 30% da sua renda, acima dos 20% de referência.");
  });

  it("fôlego curto vira alerta", () => {
    const [insight] = buildInsights(analytics({ runway_months: 1.5 }), undefined);
    expect(insight.tone).toBe("warning");
    expect(text(insight.parts)).toContain("cobre 1,5 meses de gastos");
  });
});
