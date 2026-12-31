import { expect, it } from "vitest";
import { firstSentence, portfolioBrief } from "./portfolio-brief";
import type { PortfolioSummary } from "./portfolio-api";

const position = (ticker: string, value: number, weight: number) => ({
  position_id: "id-secreto", ticker, asset_name: ticker, asset_type: "stock_br", broker: "Corretora X", currency: "BRL",
  market_value_brl: value, weight, pnl_percent: 12.34,
});

it("descreve a carteira do maior para o menor, sem dados que não ajudam", () => {
  const text = portfolioBrief({
    positions: [position("VALE3", 100, 0.1), position("PETR4", 900, 0.9)],
    total_market_value_brl: 1000, total_invested_brl: 800, total_pnl_percent: 25,
  } as unknown as PortfolioSummary);
  expect(text.indexOf("PETR4")).toBeLessThan(text.indexOf("VALE3"));
  expect(text).toContain("90,0% | 12,3%");
  expect(text).not.toMatch(/id-secreto|Corretora/);
});

it("resume pela primeira frase, sem marcação", () => {
  expect(firstSentence("## Resumo\n\n**Boa parte** está em ações.\n")).toBe("Boa parte está em ações.");
});
