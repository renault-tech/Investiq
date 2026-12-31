"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { SlidersHorizontal } from "lucide-react";
import { useAssetHistory, useAssetIndicators } from "@/hooks/useAssetData";
import type { HistoryPeriod } from "@/lib/market-api";
import { Button } from "@/components/ui/Button";
import { Menu } from "@/components/ui/Menu";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { EMA_COLORS, MACD_COLORS, RSI_COLOR, SMA_COLORS, BAND_COLOR, type ChartLayers } from "./chart-colors";

const CandlestickChart = dynamic(() => import("./CandlestickChart").then((m) => m.CandlestickChart), { ssr: false, loading: () => <Skeleton className="h-[420px]" /> });

const PERIODS: { value: HistoryPeriod; label: string; ariaLabel: string }[] = [
  { value: "1mo", label: "1M", ariaLabel: "1 mês" },
  { value: "3mo", label: "3M", ariaLabel: "3 meses" },
  { value: "6mo", label: "6M", ariaLabel: "6 meses" },
  { value: "1y", label: "1A", ariaLabel: "1 ano" },
  { value: "5y", label: "5A", ariaLabel: "5 anos" },
];
const LAYERS: { key: keyof ChartLayers; label: string; hint: string }[] = [
  { key: "sma", label: "Médias simples", hint: "20, 50 e 200 dias" },
  { key: "ema", label: "Médias exponenciais", hint: "9 e 21 dias" },
  { key: "bollinger", label: "Bandas de Bollinger", hint: "Faixa normal de oscilação" },
  { key: "rsi", label: "IFR", hint: "Força do movimento, de 0 a 100" },
  { key: "macd", label: "MACD", hint: "Mudança de direção" },
];

/** Velas, volume e indicadores de um ativo, com o período escolhido aqui. */
export function PriceChart({ ticker, height }: { ticker: string; height?: number }) {
  const [period, setPeriod] = useState<HistoryPeriod>("1y");
  const [layers, setLayers] = useState<ChartLayers>({ sma: true, ema: false, bollinger: false, rsi: false, macd: false });
  const { data: history, isLoading } = useAssetHistory(ticker, period);
  const any = Object.values(layers).some(Boolean);
  const { data: indicators } = useAssetIndicators(ticker, period, any);
  const bars = history?.bars ?? [];

  const drawn = (series: { period: number; points: { value: number | null }[] }[] | undefined, colors: Record<number, string>) =>
    (series ?? []).filter((s) => s.points.some((p) => p.value != null)).map((s) => ({ label: `${s.period} dias`, color: colors[s.period] }));
  const legend = [
    ...(layers.sma ? drawn(indicators?.sma, SMA_COLORS) : []),
    ...(layers.ema ? drawn(indicators?.ema, EMA_COLORS).map((l) => ({ ...l, label: `${l.label} exp.` })) : []),
    ...(layers.bollinger ? [{ label: "Bollinger", color: BAND_COLOR }] : []),
    ...(layers.rsi ? [{ label: "IFR", color: RSI_COLOR }] : []),
    ...(layers.macd ? [{ label: "MACD", color: MACD_COLORS.line }, { label: "Sinal", color: MACD_COLORS.signal }] : []),
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <Segmented ariaLabel="Período" value={period} onChange={setPeriod} options={PERIODS} />
        <Menu width={280} trigger={<Button size="sm" variant="secondary"><SlidersHorizontal size={14} aria-hidden /> Indicadores</Button>}>
          <div className="px-3 py-1.5 flex flex-col">
            {LAYERS.map((l) => <Switch key={l.key} label={l.label} hint={l.hint} checked={layers[l.key]} onChange={(on) => setLayers((s) => ({ ...s, [l.key]: on }))} />)}
          </div>
        </Menu>
      </div>
      {isLoading ? <Skeleton className="h-[420px]" /> : bars.length === 0 ? (
        <div className="h-[420px] flex flex-col items-center justify-center text-center gap-1">
          <p className="text-[14px] font-medium">Sem histórico de {ticker}</p>
          <p className="text-[13px] text-[var(--text-secondary)]">A fonte das cotações não respondeu ou não tem esse código. Tente de novo em alguns minutos.</p>
        </div>
      ) : (
        <>
          <CandlestickChart ticker={ticker} bars={bars} indicators={any ? indicators : undefined} layers={layers} height={height} />
          {legend.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-[12.5px] text-[var(--text-secondary)]">
              {legend.map((l) => <li key={l.label} className="flex items-center gap-1.5"><span aria-hidden className="w-3 h-[3px] rounded-full" style={{ background: l.color }} />{l.label}</li>)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
