"use client";

import { useMarketQuotes } from "@/hooks/useAssetData";
import { MARKET_INSTRUMENTS, formatInstrumentValue } from "@/lib/market-instruments";
import { formatPercent } from "@/lib/number-format";
import { changeColor } from "@/lib/money";

const TICKERS = MARKET_INSTRUMENTS.map((i) => i.ticker);

export function MarketStrip({ selected, onSelect }: { selected: string; onSelect: (ticker: string) => void }) {
  const { data: quotes, isLoading } = useMarketQuotes(TICKERS);
  const unavailable = !isLoading && !quotes?.length;
  const byTicker = new Map((quotes ?? []).map((q) => [q.ticker, q]));

  return (
    <section aria-label="Índices, câmbio e commodities" className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)] p-2 flex gap-1 overflow-x-auto [scrollbar-width:none]">
      {unavailable && <p className="px-3 py-2.5 text-[13.5px] text-[var(--text-secondary)]">As cotações do mercado estão fora do ar agora. O app tenta de novo a cada minuto.</p>}
      {!unavailable && MARKET_INSTRUMENTS.map((inst) => {
        const quote = byTicker.get(inst.ticker);
        const change = quote?.change_pct ?? null;
        const active = selected === inst.ticker;
        return (
          <button key={inst.ticker} type="button" aria-pressed={active} onClick={() => onSelect(inst.ticker)}
            className={`flex-1 min-w-[116px] text-left rounded-[12px] px-3 py-2.5 transition-colors ${active ? "bg-[var(--surface-3)]" : "hover:bg-[var(--surface-2)]"}`}>
            <span className="block text-[12.5px] text-[var(--text-secondary)] truncate">{inst.label}</span>
            <span className="block text-[15px] font-semibold tabular-nums mt-0.5">{quote ? formatInstrumentValue(quote.price, inst.kind) : isLoading ? "…" : "–"}</span>
            <span className="block text-[12.5px] tabular-nums" style={{ color: change === null ? "var(--text-muted)" : changeColor(change) }}>{change === null ? "\u00a0" : formatPercent(change, 2, { signed: true })}</span>
          </button>
        );
      })}
    </section>
  );
}
