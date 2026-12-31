"use client";

import { useMarketQuotes } from "@/hooks/useAssetData";
import { formatPercent } from "@/lib/number-format";
import type { PositionSummary } from "@/lib/portfolio-api";
import { positionName } from "./PositionsTable";

const CONCENTRATION = 0.25;

/** O que merece atenção na carteira: concentração, meta fora do lugar, quem mais
 *  mexeu hoje, melhor e pior resultado. Cada linha sai de um número da tela. */
export function ReviewCard({ positions }: { positions: PositionSummary[] }) {
  const open = positions.filter((p) => p.quantity > 0);
  const quoted = open.filter((p) => !p.ticker.startsWith("CX-"));
  const { data: quotes = [] } = useMarketQuotes(quoted.map((p) => p.ticker));
  const dayOf = new Map(quotes.map((q) => [q.ticker, q.change_pct]));

  const rows: { label: string; value: string; note: string; tone?: "bad" | "good" }[] = [];
  const signed = (v: number, digits = 1) => formatPercent(v, digits, { signed: true });

  const largest = [...open].sort((a, b) => b.weight - a.weight)[0];
  if (largest && largest.weight > CONCENTRATION && open.length > 1) rows.push({ label: "Concentração", value: formatPercent(largest.weight * 100, 0), note: `${positionName(largest)} passa de ${formatPercent(CONCENTRATION * 100, 0)} da carteira`, tone: "bad" });

  const off = open.filter((p) => p.rebalance_action && p.rebalance_action !== "hold");
  if (off.length > 0) rows.push({ label: "Fora da meta", value: String(off.length), note: off.slice(0, 3).map(positionName).join(", ") });

  // Variação do dia ponderada pelo peso; quem não tem cotação fica fora da conta.
  const moving = quoted.filter((p) => dayOf.get(p.ticker) != null);
  const weight = moving.reduce((s, p) => s + p.weight, 0);
  if (moving.length > 1 && weight > 0) {
    const day = moving.reduce((s, p) => s + p.weight * dayOf.get(p.ticker)!, 0) / weight;
    const top = [...moving].sort((a, b) => Math.abs(dayOf.get(b.ticker)!) - Math.abs(dayOf.get(a.ticker)!))[0];
    rows.push({ label: "Hoje", value: signed(day, 2), note: `${top.ticker} foi quem mais mexeu: ${signed(dayOf.get(top.ticker)!, 2)}`, tone: day >= 0 ? "good" : "bad" });
  }

  const ranked = quoted.filter((p) => p.cost_basis_brl > 0).sort((a, b) => b.pnl_percent - a.pnl_percent);
  if (ranked.length >= 2) {
    const [best, worst] = [ranked[0], ranked[ranked.length - 1]];
    rows.push({ label: "Melhor resultado", value: signed(best.pnl_percent), note: best.ticker, tone: best.pnl_percent >= 0 ? "good" : "bad" });
    rows.push({ label: "Pior resultado", value: signed(worst.pnl_percent), note: worst.ticker, tone: worst.pnl_percent >= 0 ? "good" : "bad" });
  }

  return (
    <div>
      <h2 className="sr-only">Destaques</h2>
      {rows.length === 0 ? <p className="text-[13.5px] text-[var(--text-secondary)]">Com dois ou mais ativos, os destaques da carteira aparecem aqui.</p> : (
        <dl className="grid gap-x-8 gap-y-4 grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-3">
              <dt className="min-w-0"><span className="block text-[13.5px]">{r.label}</span><span className="block text-[12.5px] text-[var(--text-muted)] truncate">{r.note}</span></dt>
              <dd className={`text-[15px] font-semibold tabular-nums ${r.tone === "bad" ? "text-[var(--danger)]" : r.tone === "good" ? "text-[var(--accent)]" : ""}`}>{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
