import { assetTypeLabel } from "@/components/charts/chartTheme";
import { formatBRL } from "./money";
import type { PortfolioSummary } from "./portfolio-api";

const pct = (v: number) => `${v.toFixed(1).replace(".", ",")}%`;

/** A carteira em texto, para o modelo ler. Só o necessário: nada de
 *  identificadores nem de corretora. */
export function portfolioBrief(summary: PortfolioSummary): string {
  const rows = [...summary.positions]
    .sort((a, b) => b.market_value_brl - a.market_value_brl)
    .map((p) => [p.ticker, p.asset_name, assetTypeLabel(p.asset_type), p.currency, formatBRL(p.market_value_brl), pct(p.weight * 100), pct(p.pnl_percent)].join(" | "));
  return [
    `Carteira com ${rows.length} ${rows.length === 1 ? "ativo" : "ativos"}, valendo ${formatBRL(summary.total_market_value_brl)}. Foram investidos ${formatBRL(summary.total_invested_brl)}, resultado de ${pct(summary.total_pnl_percent)}.`,
    "Código | Nome | Classe | Moeda | Valor | Peso na carteira | Resultado",
    ...rows,
  ].join("\n");
}

/** Primeira frase do texto, sem marcação, para a lista de análises. */
export function firstSentence(markdown: string): string {
  const line = markdown.split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("#")) ?? "";
  return line.replace(/[*_`>]|^[-•]\s*/g, "").slice(0, 200);
}
