import { describe, expect, it } from "vitest";
import { buildDarfs } from "./darf";
import type { DarfItem } from "./taxes-api";

const item = (month: string, asset_class: "stock_br" | "fii", valor: number): DarfItem => ({ month, asset_class, valor, codigo_receita: "6015", competencia: month, vencimento: `${month}-28` });

describe("DARF", () => {
  it("junta ações e FIIs do mesmo mês", () => {
    const { darfs } = buildDarfs([item("2026-03", "fii", 50), item("2026-03", "stock_br", 100)]);
    expect(darfs).toHaveLength(1);
    expect(darfs[0].amount).toBe(150);
  });
  it("leva o que não chega a R$ 10 para o mês seguinte", () => {
    const { darfs, carried } = buildDarfs([item("2026-03", "fii", 6), item("2026-05", "fii", 7), item("2026-06", "fii", 3)]);
    expect(darfs.map((d) => [d.month, d.amount])).toEqual([["2026-05", 13]]);
    expect(carried).toBe(3);
  });
});
