"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBR, formatDay, monthLabel, monthTicks } from "@/lib/dates";
import { formatPercent } from "@/lib/number-format";
import type { BenchmarkPoint } from "@/lib/portfolio-api";

type SeriesKey = "portfolio_pct" | "cdi_pct" | "ibov_pct" | "nasdaq_pct" | "sp500_pct";

/** Cores fixas (--chart-*), separadas do acento que a pessoa escolhe em
 *  Configurações: a cor segue a série, não a posição na lista. */
const SERIES: { key: SeriesKey; label: string; color: string }[] = [
  { key: "portfolio_pct", label: "Carteira", color: "var(--chart-portfolio)" },
  { key: "cdi_pct", label: "CDI", color: "var(--chart-cdi)" },
  { key: "ibov_pct", label: "Ibovespa", color: "var(--chart-ibov)" },
  { key: "nasdaq_pct", label: "Nasdaq", color: "var(--chart-nasdaq)" },
  { key: "sp500_pct", label: "S&P 500", color: "var(--chart-sp500)" },
];
const TICK = { fontSize: 12, fill: "var(--text-muted)" };

export function BenchmarkChart({ data }: { data: BenchmarkPoint[] }) {
  const [visible, setVisible] = useState<Set<SeriesKey>>(new Set(["portfolio_pct", "cdi_pct", "ibov_pct"]));
  const toggle = (key: SeriesKey) => setVisible((prev) => { const next = new Set(prev); if (!next.delete(key)) next.add(key); return next; });

  const available = SERIES.filter((s) => data.some((p) => p[s.key] !== null));
  const shown = available.filter((s) => visible.has(s.key));
  const last = data.at(-1);
  const long = new Set(data.map((p) => p.date.slice(0, 7))).size > 3;

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-wrap items-center gap-2 pb-3" role="group" aria-label="Séries do gráfico">
        {available.map((s) => {
          const on = visible.has(s.key);
          const end = last?.[s.key];
          return (
            <button
              key={s.key}
              type="button"
              // A carteira é a referência de tudo: não desliga.
              disabled={s.key === "portfolio_pct"}
              onClick={() => toggle(s.key)}
              aria-pressed={on}
              className={`h-8 px-3 rounded-full inline-flex items-center gap-2 text-[12.5px] border transition-colors ${on ? "border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--text-primary)]" : "border-[var(--border)] text-[var(--text-secondary)] enabled:hover:text-[var(--text-primary)]"}`}
            >
              <span aria-hidden className="w-2.5 h-2.5 rounded-full border-2" style={{ borderColor: s.color, background: on ? s.color : "transparent" }} />
              {s.label}
              {on && end != null && <span className="tabular-nums font-medium">{formatPercent(end, 1, { signed: true })}</span>}
            </button>
          );
        })}
      </div>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid-line)" vertical={false} />
            <XAxis dataKey="date" ticks={long ? monthTicks(data.map((p) => p.date)) : undefined} tickFormatter={(d: string) => (long ? monthLabel(d.slice(0, 7), { short: true }) : formatDay(d.slice(0, 10)))} tick={TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={long ? 4 : 36} />
            <YAxis tickFormatter={(v: number) => formatPercent(v, 0)} tick={TICK} tickLine={false} axisLine={false} width={48} tickCount={5} />
            <ReferenceLine y={0} stroke="var(--border-strong)" />
            <Tooltip
              cursor={{ stroke: "var(--border-strong)" }}
              content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as BenchmarkPoint | undefined) : undefined;
                if (!p) return null;
                return (
                  <div className="glass-pop rounded-[12px] px-3.5 py-2.5 text-[12.5px] flex flex-col gap-1">
                    <b className="font-semibold">{formatBR(p.date.slice(0, 10))}</b>
                    {shown.map((s) => p[s.key] != null && (
                      <span key={s.key} className="flex items-center gap-2">
                        <span aria-hidden className="w-2 h-2 rounded-full" style={{ background: s.color }} />
                        <span className="text-[var(--text-secondary)]">{s.label}</span>
                        <span className="ml-auto pl-5 tabular-nums font-medium">{formatPercent(p[s.key]!, 1, { signed: true })}</span>
                      </span>
                    ))}
                  </div>
                );
              }}
            />
            {shown.map((s) => <Line key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} connectNulls />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="pt-2 text-[12.5px] text-[var(--text-muted)]">Aportes e retiradas não entram na linha da carteira: ela mostra só o rendimento.</p>
    </div>
  );
}
