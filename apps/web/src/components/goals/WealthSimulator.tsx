"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRLCompact } from "@/components/charts/chartTheme";
import { MoneyField } from "@/components/ui/MoneyField";
import { Segmented } from "@/components/ui/Segmented";
import { useMask } from "@/hooks/useMask";
import { durationText, monthsToReach, project } from "@/lib/goal-plan";
import { formatBRL } from "@/lib/money";
import { formatPercent } from "@/lib/number-format";

/** Retorno acima da inflação, então todos os valores estão em dinheiro de hoje. */
const RATES = [
  { key: "low", rate: 0.04, label: "Cauteloso", color: "var(--chart-nasdaq)" },
  { key: "mid", rate: 0.06, label: "Médio", color: "var(--accent)" },
  { key: "high", rate: 0.08, label: "Otimista", color: "var(--chart-portfolio)" },
] as const;
const TICK = { fontSize: 12, fill: "var(--text-muted)" };
type Row = { year: number; low: number; mid: number; high: number };

/** Quando a carteira passa a pagar as contas. Alvo: 25 vezes o gasto de um ano,
 *  a "regra dos 4%". Parte do que a pessoa tem, guarda e gasta de verdade. */
export function WealthSimulator({ invested, averageSaving, averageExpense }: { invested: number; averageSaving: number; averageExpense: number }) {
  const mask = useMask();
  const [saving, setSaving] = useState<number | null>(null);
  const [spending, setSpending] = useState<number | null>(null);
  const [horizon, setHorizon] = useState<"10" | "20" | "30">("20");
  const round = (v: number) => Math.round(v / 50) * 50;
  const contribution = saving ?? round(Math.max(0, averageSaving));
  const income = spending ?? (round(averageExpense) || 5000);

  const target = income * 12 * 25;
  const reach = RATES.map((r) => ({ ...r, months: monthsToReach(invested, contribution, r.rate, target) }));
  const mid = reach[1].months;
  const years = Number(horizon);
  const [low, middle, high] = RATES.map((r) => project(invested, contribution, r.rate, years));
  const data: Row[] = low.map((v, year) => ({ year, low: v, mid: middle[year], high: high[year] }));

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-[13px] text-[var(--text-secondary)]">Viver da carteira</h2>
          <p className="text-[clamp(26px,2.4vw,38px)] leading-[1.15] font-semibold tracking-[-.035em]">{mid === null ? "Mais de 60 anos" : durationText(mid)}</p>
          <p className="text-[13px] text-[var(--text-secondary)] mt-1">até juntar {mask(formatBRL(target))} e receber {mask(formatBRL(income))} por mês</p>
        </div>
        <Segmented ariaLabel="Horizonte do gráfico" value={horizon} onChange={setHorizon} options={[{ value: "10", label: "10 anos" }, { value: "20", label: "20 anos" }, { value: "30", label: "30 anos" }]} />
      </div>

      <div className="grid sm:grid-cols-2 gap-4 mt-5 max-w-[560px]">
        <MoneyField label="Quanto guarda por mês" value={contribution} onChange={(v) => setSaving(v ?? 0)} hint={averageSaving > 0 ? `Sua média é ${mask(formatBRL(averageSaving))}` : undefined} />
        <MoneyField label="Quanto quer receber por mês" value={income} onChange={(v) => setSpending(v ?? 0)} hint={averageExpense > 0 ? `Você gasta ${mask(formatBRL(averageExpense))} em média` : undefined} />
      </div>

      <ul className="flex flex-wrap gap-x-6 gap-y-2 mt-5 text-[13px]">
        {reach.map((r) => (
          <li key={r.key} className="flex items-center gap-2">
            <span aria-hidden className="w-3 h-[3px] rounded-full" style={{ background: r.color }} />
            <span className="text-[var(--text-secondary)]">{r.label}, {formatPercent(r.rate * 100, 0)} ao ano</span>
            <span className="font-medium">{r.months === null ? "não chega" : durationText(r.months)}</span>
          </li>
        ))}
      </ul>

      <div className="flex-1 min-h-[240px] mt-3">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid-line)" vertical={false} />
            <XAxis dataKey="year" type="number" domain={[0, years]} ticks={[0, 1, 2, 3, 4].map((i) => (years / 4) * i).filter(Number.isInteger)} tickFormatter={(y: number) => (y === 0 ? "hoje" : `${y} anos`)} tick={TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
            <YAxis tickFormatter={(v: number) => mask(formatBRLCompact(v).replace(/ /g, "\u00a0"))} tick={TICK} tickLine={false} axisLine={false} width={76} tickCount={5} />
            {target <= Math.max(...high) * 1.05 && <ReferenceLine y={target} stroke="var(--text-muted)" strokeDasharray="4 4" label={{ value: "seu alvo", position: "insideTopLeft", fontSize: 12, fill: "var(--text-secondary)" }} />}
            <Tooltip
              cursor={{ stroke: "var(--border-strong)" }}
              content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as Row | undefined) : undefined;
                if (!p) return null;
                return (
                  <div className="glass-pop rounded-[12px] px-3.5 py-2.5 text-[12.5px] flex flex-col gap-1">
                    <b className="font-semibold">{p.year === 0 ? "Hoje" : `Em ${p.year} ${p.year === 1 ? "ano" : "anos"}`}</b>
                    {[...RATES].reverse().map((r) => <span key={r.key} className="flex justify-between gap-6"><span className="text-[var(--text-secondary)]">{r.label}</span><span className="tabular-nums font-medium">{mask(formatBRL(p[r.key]))}</span></span>)}
                  </div>
                );
              }}
            />
            {RATES.map((r) => <Line key={r.key} dataKey={r.key} type="monotone" stroke={r.color} strokeWidth={r.key === "mid" ? 2.25 : 1.75} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-[12.5px] text-[var(--text-muted)] mt-3">Em valores de hoje, já sem a inflação. O mercado oscila: sirva-se do ritmo, não da data exata.</p>
    </div>
  );
}
