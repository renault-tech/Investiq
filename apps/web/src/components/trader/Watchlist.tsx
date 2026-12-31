"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { useSparklines } from "@/hooks/useAssetData";
import { useAddToWatchlist, useRemoveFromWatchlist, useWatchlist } from "@/hooks/useWatchlist";
import { formatTickerPrice } from "@/lib/market-instruments";
import { formatPercent } from "@/lib/number-format";
import { Skeleton } from "@/components/ui/Skeleton";
import { Sparkline } from "./Sparkline";
import { changeColor } from "@/lib/money";

/** Papéis muito negociados e ETFs de índice, para começar com um clique. */
const QUICK_ADD = ["PETR4", "VALE3", "ITUB4", "BBAS3", "WEGE3", "BOVA11", "IVVB11"];

export function Watchlist({ selected, onSelect }: { selected: string; onSelect: (ticker: string) => void }) {
  const { data: items = [], isLoading } = useWatchlist();
  const { data: sparklines } = useSparklines(items.map((i) => i.ticker));
  const closes = new Map((sparklines ?? []).map((s) => [s.ticker, s.closes]));
  const add = useAddToWatchlist();
  const remove = useRemoveFromWatchlist();
  const [ticker, setTicker] = useState("");
  const follow = (code: string) => { if (code) add.mutate(code, { onSuccess: () => { setTicker(""); onSelect(code); } }); };

  return (
    <div className="h-full flex flex-col">
      <h2 className="text-[14px] font-semibold">Acompanhando</h2>
      <form className="relative mt-3" onSubmit={(e) => { e.preventDefault(); follow(ticker.trim()); }}>
        <input value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} placeholder="Adicionar código" aria-label="Código do ativo para acompanhar" maxLength={20}
          className="w-full h-10 pl-3.5 pr-11 rounded-[11px] border border-[var(--border)] bg-[var(--control)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]" />
        <button type="submit" disabled={!ticker.trim() || add.isPending} aria-label="Adicionar" className="absolute right-1 top-1 w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] disabled:opacity-40"><Plus size={16} /></button>
      </form>

      {isLoading ? <div className="flex flex-col gap-2 mt-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div> : items.length === 0 ? (
        <div className="mt-4">
          <p className="text-[13.5px] text-[var(--text-secondary)]">Siga o preço de um ativo sem precisar ter comprado. Comece por um destes:</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {QUICK_ADD.map((t) => <button key={t} type="button" disabled={add.isPending} onClick={() => follow(t)} className="h-8 px-3 rounded-full border border-[var(--border)] text-[12.5px] font-medium hover:border-[var(--border-strong)] disabled:opacity-50">{t}</button>)}
          </div>
        </div>
      ) : (
        <ul className="mt-3 -mx-2 flex flex-col gap-0.5 overflow-y-auto [scrollbar-width:thin] max-h-[480px]">
          {items.map((item) => {
            const active = selected === item.ticker;
            const change = item.change_pct;
            return (
              <li key={item.id} className={`group relative rounded-[11px] transition-colors ${active ? "bg-[var(--surface-3)]" : "hover:bg-[var(--surface-2)]"}`}>
                <button type="button" aria-pressed={active} onClick={() => onSelect(item.ticker)} className="w-full flex items-center gap-3 px-2.5 py-2 pr-9 text-left">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] font-medium">{item.ticker}</span>
                    <span className="block text-[12.5px] text-[var(--text-muted)] truncate">{item.name && item.name !== item.ticker ? item.name : "\u00a0"}</span>
                  </span>
                  <Sparkline closes={closes.get(item.ticker) ?? []} width={56} height={22} />
                  <span className="text-right tabular-nums min-w-[78px]">
                    <span className="block text-[13.5px]">{item.price == null ? "Sem cotação" : formatTickerPrice(item.ticker, item.price, item.currency)}</span>
                    <span className="block text-[12.5px]" style={{ color: change == null ? "var(--text-muted)" : changeColor(change) }}>{change == null ? "\u00a0" : formatPercent(change, 2, { signed: true })}</span>
                  </span>
                </button>
                <button type="button" onClick={() => remove.mutate(item.id)} aria-label={`Deixar de acompanhar ${item.ticker}`} className="absolute right-0.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--danger)] md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100"><X size={14} /></button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
