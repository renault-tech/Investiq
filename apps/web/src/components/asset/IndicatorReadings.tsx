"use client";

import { useAssetHistory, useAssetIndicators } from "@/hooks/useAssetData";
import { formatPercent } from "@/lib/number-format";
import { movingAveragesAbove, readMacd, readRsi, volatility30d, type Tone } from "@/lib/technical-radar";

const COLOR: Record<Tone, string> = { up: "var(--accent)", down: "var(--danger)", warn: "var(--warning)", neutral: "var(--text-primary)" };
const num = (v: number, digits: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Quatro leituras do gráfico, em um ano de pregões para a média longa existir. */
export function IndicatorReadings({ ticker }: { ticker: string }) {
  const { data: history } = useAssetHistory(ticker, "1y");
  const { data: indicators } = useAssetIndicators(ticker, "1y", true);
  const bars = history?.bars ?? [];
  if (!indicators || bars.length === 0) return null;

  const rsi = indicators.rsi.filter((p) => p.rsi != null).at(-1)?.rsi ?? null;
  const macd = indicators.macd.filter((p) => p.histogram != null).slice(-2).map((p) => p.histogram as number);
  const macdRead = readMacd(macd.at(-1) ?? null, macd.length > 1 ? macd[0] : null);
  const rsiRead = readRsi(rsi);
  const averages = movingAveragesAbove(bars[bars.length - 1].close, indicators);
  const vol = volatility30d(bars);

  const cells: { label: string; value: string; note: string; tone: Tone }[] = [
    { label: "IFR de 14 dias", value: rsi == null ? "Sem dados" : num(rsi, 0), note: rsiRead.text, tone: rsiRead.tone },
    { label: "MACD", value: macd.length ? num(macd.at(-1)!, 2) : "Sem dados", note: macdRead.text, tone: macdRead.tone },
    { label: "Médias móveis", value: averages.total ? `Acima de ${averages.above} em ${averages.total}` : "Sem dados", note: averages.above * 2 > averages.total ? "Tendência de alta" : "Tendência de baixa", tone: "neutral" },
    { label: "Oscilação por dia", value: vol == null ? "Sem dados" : formatPercent(vol, 1), note: "Média dos últimos 30 pregões", tone: "neutral" },
  ];
  return (
    <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 mt-5 pt-5 border-t border-[var(--border)]">
      {cells.map((c) => (
        <div key={c.label}>
          <dt className="text-[12.5px] text-[var(--text-secondary)]">{c.label}</dt>
          <dd className="text-[17px] font-semibold tabular-nums mt-0.5" style={{ color: COLOR[c.tone] }}>{c.value}</dd>
          <dd className="text-[12.5px] text-[var(--text-muted)] mt-0.5">{c.note}</dd>
        </div>
      ))}
    </dl>
  );
}
