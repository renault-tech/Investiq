"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, Star } from "lucide-react";
import { toast } from "sonner";
import { useAssetFundamentals, useAssetHistory, useAssetIndicators } from "@/hooks/useAssetData";
import { useMask } from "@/hooks/useMask";
import { usePortfolioSummary } from "@/hooks/usePortfolioSummary";
import { useAddToWatchlist, useRemoveFromWatchlist, useWatchlist } from "@/hooks/useWatchlist";
import { formatTickerPrice } from "@/lib/market-instruments";
import { formatBRL } from "@/lib/money";
import { formatPercent } from "@/lib/number-format";
import { CONSOLIDATED_ID } from "@/lib/portfolio-api";
import { streamAnalysis } from "@/lib/sse";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { Skeleton } from "@/components/ui/Skeleton";
import { FundamentalsGrid } from "./FundamentalsGrid";
import { IndicatorReadings } from "./IndicatorReadings";
import { PriceAlerts } from "./PriceAlerts";
import { PriceChart } from "./PriceChart";

const ReactMarkdown = dynamic(() => import("react-markdown"), { ssr: false });

const PROMPT = "Estruture em: visão geral, comportamento do preço, fundamentos e riscos. Seja direto, em português.";
const SYSTEM = "Você analisa ativos do mercado brasileiro e internacional. Use apenas os dados fornecidos e diga quando um dado faltar. Não invente números e não recomende compra ou venda.";

export function AssetClient({ ticker }: { ticker: string }) {
  const mask = useMask();
  const { data: history } = useAssetHistory(ticker, "1y");
  const { data: indicators } = useAssetIndicators(ticker, "1y", true);
  const { data: fundamentals, isLoading: loadingFundamentals } = useAssetFundamentals(ticker);
  const { data: summary } = usePortfolioSummary(CONSOLIDATED_ID);
  const { data: watchlist = [] } = useWatchlist();
  const follow = useAddToWatchlist();
  const unfollow = useRemoveFromWatchlist();
  const [report, setReport] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);

  const bars = history?.bars ?? [];
  const last = bars.at(-1), previous = bars.at(-2);
  const change = last && previous?.close ? (last.close / previous.close - 1) * 100 : null;
  const watched = watchlist.find((w) => w.ticker === ticker);
  const held = (summary?.positions ?? []).filter((p) => p.ticker === ticker && p.quantity > 0);
  const sum = (pick: (p: (typeof held)[number]) => number) => held.reduce((s, p) => s + pick(p), 0);
  const quantity = sum((p) => p.quantity), value = sum((p) => p.market_value_brl), cost = sum((p) => p.cost_basis_brl);
  const result = value - cost;

  const analyze = async () => {
    setWriting(true);
    setReport("");
    const context = {
      ativo: ticker,
      fundamentos: fundamentals ?? "indisponível",
      ifr: indicators?.rsi.filter((p) => p.rsi !== null).at(-1)?.rsi ?? "indisponível",
      fechamentos: bars.slice(-30).map((b) => ({ data: b.date.slice(0, 10), fechamento: b.close })),
    };
    try {
      const { text } = await streamAnalysis({ messages: [{ role: "user", content: `Analise ${ticker} com os dados abaixo. ${PROMPT}\n\n${JSON.stringify(context)}` }], system: SYSTEM }, setReport);
      setReport(text);
    } catch {
      toast.error("Não foi possível gerar a análise. Confira a chave de IA em Configurações.");
      setReport(null);
    } finally {
      setWriting(false);
    }
  };

  const position = [
    { label: "Quantidade", value: mask(quantity.toLocaleString("pt-BR", { maximumFractionDigits: 6 })) },
    { label: "Preço médio", value: quantity > 0 ? mask(formatBRL(cost / quantity)) : "" },
    { label: "Vale hoje", value: mask(formatBRL(value)) },
    { label: "Resultado", value: mask(`${result > 0 ? "+" : ""}${formatBRL(result)}`), color: result >= 0 ? "var(--accent)" : "var(--danger)", note: cost > 0 ? formatPercent((result / cost) * 100, 1, { signed: true }) : "" },
  ];

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <Link href="/investments" className="inline-flex items-center gap-1.5 self-start min-h-8 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"><ArrowLeft size={15} aria-hidden /> Investimentos</Link>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-.035em] leading-tight">{ticker}</h1>
          <p className="text-[13.5px] text-[var(--text-secondary)]">{[fundamentals?.name, fundamentals?.sector].filter(Boolean).join(", ")}</p>
        </div>
        {last && (
          <p className="tabular-nums md:mr-auto md:ml-8"><span className="text-[24px] font-semibold tracking-[-.03em]">{formatTickerPrice(ticker, last.close)}</span>
            {change !== null && <span className="text-[13.5px] ml-2.5" style={{ color: change >= 0 ? "var(--accent)" : "var(--danger)" }}>{formatPercent(change, 2, { signed: true })}</span>}</p>
        )}
        <div className="flex gap-2">
          <Button variant="secondary" aria-pressed={!!watched} loading={follow.isPending || unfollow.isPending} onClick={() => (watched ? unfollow.mutate(watched.id) : follow.mutate(ticker))}>
            <Star size={16} fill={watched ? "currentColor" : "none"} aria-hidden /> {watched ? "Acompanhando" : "Acompanhar"}
          </Button>
          <Button variant="secondary" onClick={analyze} loading={writing}>Gerar análise</Button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2.6fr)_minmax(320px,1fr)]">
        <Panel><PriceChart ticker={ticker} /><IndicatorReadings ticker={ticker} /></Panel>
        <div className="flex flex-col gap-4">
          {held.length > 0 && (
            <Panel title="Sua posição" aside={held.length > 1 ? `Em ${held.length} carteiras` : held[0].portfolio_name}>
              <dl className="grid grid-cols-2 gap-x-5 gap-y-4">
                {position.map((p) => <div key={p.label}><dt className="text-[12.5px] text-[var(--text-secondary)]">{p.label}</dt><dd className="text-[16px] font-semibold tabular-nums mt-0.5" style={{ color: p.color }}>{p.value}</dd>{p.note && <dd className="text-[12.5px] text-[var(--text-muted)] tabular-nums">{p.note}</dd>}</div>)}
              </dl>
            </Panel>
          )}
          <FundamentalsGrid ticker={ticker} fundamentals={fundamentals} isLoading={loadingFundamentals} />
          <PriceAlerts ticker={ticker} price={last?.close} />
        </div>
      </div>

      {report !== null && (
        <Panel title={`Análise de ${ticker}`} aside={writing ? "Escrevendo" : "Escrita por IA com os dados desta tela. Pode conter erros."}>
          {report ? (
            <div aria-live="polite" className="text-[14.5px] leading-[1.7] max-w-[75ch] text-[var(--text-secondary)] [&_h1]:text-[16px] [&_h2]:text-[16px] [&_h3]:text-[15px] [&_:is(h1,h2,h3)]:font-semibold [&_:is(h1,h2,h3)]:mt-5 [&_:is(h1,h2,h3)]:mb-1.5 [&_:is(h1,h2,h3,strong)]:text-[var(--text-primary)] [&_p]:my-2.5 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-1"><ReactMarkdown>{report}</ReactMarkdown></div>
          ) : <div className="flex flex-col gap-2">{["w-3/4", "w-full", "w-2/3"].map((w) => <Skeleton key={w} className={`h-4 ${w}`} />)}</div>}
        </Panel>
      )}
    </div>
  );
}
