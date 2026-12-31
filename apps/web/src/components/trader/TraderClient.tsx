"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useMarketQuotes } from "@/hooks/useAssetData";
import { useMask } from "@/hooks/useMask";
import { usePortfolioSummary } from "@/hooks/usePortfolioSummary";
import { useWatchlist } from "@/hooks/useWatchlist";
import { formatBR } from "@/lib/dates";
import { getAssetHistory, getAssetIndicators } from "@/lib/market-api";
import { MARKET_INSTRUMENTS, formatTickerPrice } from "@/lib/market-instruments";
import { formatBRL } from "@/lib/money";
import { formatPercent } from "@/lib/number-format";
import { CONSOLIDATED_ID, listInvestmentTransactions, type InvestmentTransaction } from "@/lib/portfolio-api";
import { signalOf, type Signal } from "@/lib/technical-radar";
import { closedSales } from "@/lib/trade-journal";
import { IndicatorReadings } from "@/components/asset/IndicatorReadings";
import { PriceAlerts } from "@/components/asset/PriceAlerts";
import { PriceChart } from "@/components/asset/PriceChart";
import { Panel } from "@/components/ui/Panel";
import { MarketStrip } from "./MarketStrip";
import { Watchlist } from "./Watchlist";

/** Cada ativo custa duas consultas ao provedor de preços. */
const SIGNAL_LIMIT = 8;

export function TraderClient() {
  const mask = useMask();
  const { data: watchlist = [] } = useWatchlist();
  const [chosen, setChosen] = useState<string | null>(null);
  // Sem nada na lista, abre no Ibovespa em vez de uma área vazia.
  const ticker = chosen ?? watchlist[0]?.ticker ?? MARKET_INSTRUMENTS[0].ticker;
  const item = watchlist.find((w) => w.ticker === ticker);
  const instrument = MARKET_INSTRUMENTS.find((i) => i.ticker === ticker);
  const { data: quotes } = useMarketQuotes(MARKET_INSTRUMENTS.map((i) => i.ticker));
  const quote = item ?? quotes?.find((q) => q.ticker === ticker);
  const change = quote?.change_pct ?? null;

  const tracked = watchlist.slice(0, SIGNAL_LIMIT).map((w) => w.ticker);
  const signals = useQueries({
    queries: tracked.flatMap((t) => [
      { queryKey: ["asset-history", t, "6mo"], queryFn: () => getAssetHistory(t, "6mo"), staleTime: 5 * 60_000, retry: 1 },
      { queryKey: ["asset-indicators", t, "6mo"], queryFn: () => getAssetIndicators(t, "6mo"), staleTime: 5 * 60_000, retry: 1 },
    ]),
    combine: (results) =>
      tracked.map((t, i) => {
        const history = results[i * 2].data as Awaited<ReturnType<typeof getAssetHistory>> | undefined;
        const indicators = results[i * 2 + 1].data as Awaited<ReturnType<typeof getAssetIndicators>> | undefined;
        return history && indicators ? signalOf(t, history.bars, indicators) : null;
      }).filter((s): s is Signal => s !== null),
  });

  const { data: consolidated } = usePortfolioSummary(CONSOLIDATED_ID);
  const positions = consolidated?.positions;
  const { data: transactions } = useQuery({ queryKey: ["investment-transactions"], queryFn: () => listInvestmentTransactions(), staleTime: 60_000, enabled: !!positions?.length });
  const sales = useMemo(() => {
    const byPosition = new Map<string, InvestmentTransaction[]>();
    for (const t of transactions ?? []) byPosition.set(t.position_id, [...(byPosition.get(t.position_id) ?? []), t]);
    return (positions ?? []).flatMap((p) => closedSales(p.ticker, byPosition.get(p.position_id) ?? [])).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  }, [positions, transactions]);

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <MarketStrip selected={ticker} onSelect={setChosen} />

      <div className="grid gap-4 lg:grid-cols-[minmax(300px,3fr)_minmax(0,9fr)]">
        <div className="max-lg:order-last flex flex-col gap-4">
          <Panel className="flex-1"><Watchlist selected={ticker} onSelect={setChosen} /></Panel>
          <PriceAlerts />
        </div>
        <Panel>
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div className="min-w-0">
              <h2 className="text-[20px] font-semibold tracking-[-.02em]">{instrument && !item ? instrument.label : ticker}</h2>
              <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
                {item?.name && item.name !== ticker ? item.name : instrument ? "Referência de mercado" : ""}
                {!instrument && <> <Link href={`/investments/${encodeURIComponent(ticker)}`} className="text-[var(--accent)] hover:underline">Ver detalhes</Link></>}
              </p>
            </div>
            {quote?.price != null && (
              <div className="text-right">
                <p className="text-[24px] font-semibold tracking-[-.03em] tabular-nums leading-tight">{formatTickerPrice(ticker, quote.price, quote.currency)}</p>
                {change != null && <p className="text-[13px] tabular-nums" style={{ color: change >= 0 ? "var(--accent)" : "var(--danger)" }}>{formatPercent(change, 2, { signed: true })} no dia</p>}
              </div>
            )}
          </div>
          <PriceChart ticker={ticker} />
          <IndicatorReadings ticker={ticker} />
        </Panel>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Movimentos na sua lista">
          {signals.length === 0 ? <p className="text-[13.5px] text-[var(--text-secondary)]">{watchlist.length ? "Nada fora do comum nos ativos que você acompanha." : "Adicione ativos à lista para ver aqui quando um deles fugir do normal."}</p> : (
            <ul className="divide-y divide-[var(--border)] -my-2">
              {signals.map((s) => (
                <li key={s.ticker}>
                  <button type="button" onClick={() => setChosen(s.ticker)} className="w-full flex items-start gap-3 py-2.5 text-left">
                    {s.tone === "up" ? <TrendingUp size={17} className="mt-0.5 text-[var(--accent)]" aria-hidden /> : <TrendingDown size={17} className="mt-0.5 text-[var(--danger)]" aria-hidden />}
                    <span><span className="block text-[13.5px] font-medium">{s.ticker}</span><span className="block text-[12.5px] text-[var(--text-secondary)] mt-0.5">{s.text}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[12.5px] text-[var(--text-muted)] mt-4">Descrevem o preço, não são recomendação de compra ou venda.</p>
        </Panel>
        <Panel title="Últimas vendas">
          {sales.length === 0 ? <p className="text-[13.5px] text-[var(--text-secondary)]">Quando você lançar uma venda, o lucro ou prejuízo dela aparece aqui.</p> : (
            <ul className="divide-y divide-[var(--border)] -my-2">
              {sales.map((s) => (
                <li key={s.key} className="flex items-center justify-between gap-3 py-2.5">
                  <span><span className="block text-[13.5px] font-medium">{s.ticker}</span><span className="block text-[12.5px] text-[var(--text-muted)]">{mask(s.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 6 }))} em {formatBR(s.date.slice(0, 10))}</span></span>
                  <span className="text-right tabular-nums">
                    <span className="block text-[13.5px] font-medium" style={{ color: s.result >= 0 ? "var(--accent)" : "var(--danger)" }}>{mask(`${s.result > 0 ? "+" : ""}${formatBRL(s.result)}`)}</span>
                    {s.resultPct !== null && <span className="block text-[12.5px] text-[var(--text-muted)]">{formatPercent(s.resultPct, 1, { signed: true })}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
