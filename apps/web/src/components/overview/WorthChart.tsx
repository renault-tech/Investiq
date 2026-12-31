"use client";

import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRLCompact } from "@/components/charts/chartTheme";
import { useMask } from "@/hooks/useMask";
import { formatBR, formatDay, monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { WorthPoint } from "@/lib/net-worth";

const TICK = { fontSize: 12, fill: "var(--text-muted)" };
const nb = (s: string) => s.replace(/ /g, "\u00a0");

export function WorthChart({ points }: { points: WorthPoint[] }) {
  const mask = useMask();
  const months = new Set(points.map((p) => p.date.slice(0, 7))).size;
  const long = months > 3;
  // Um rótulo por mês em períodos longos, pelo primeiro registro do mês.
  const ticks = long ? points.filter((p, i) => i > 0 && p.date.slice(0, 7) !== points[i - 1].date.slice(0, 7)).map((p) => p.date) : undefined;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--grid-line)" vertical={false} />
        <XAxis dataKey="date" ticks={ticks} tickFormatter={(d: string) => (long ? monthLabel(d.slice(0, 7), { short: true }) : formatDay(d.slice(0, 10)))} tick={TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={36} />
        <YAxis domain={["auto", "auto"]} tickFormatter={(v: number) => mask(nb(formatBRLCompact(v)))} tick={TICK} tickLine={false} axisLine={false} width={72} tickCount={4} />
        <Tooltip
          cursor={{ stroke: "var(--border-strong)" }}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as WorthPoint | undefined) : undefined;
            if (!p) return null;
            const line = (label: string, v: number) => <div className="flex justify-between gap-6"><span className="text-[var(--text-secondary)]">{label}</span><span className="tabular-nums font-medium">{mask(formatBRL(v))}</span></div>;
            return (
              <div className="glass-pop rounded-[12px] px-3.5 py-2.5 text-[12.5px] flex flex-col gap-1">
                <b className="font-semibold">{formatBR(p.date.slice(0, 10))}</b>
                {line("Valor", p.value)}
                {line("Aplicado", p.invested)}
                {line(p.value >= p.invested ? "Lucro" : "Prejuízo", Math.abs(p.value - p.invested))}
              </div>
            );
          }}
        />
        <Area dataKey="value" type="monotone" stroke="var(--accent)" strokeWidth={2.25} fill="var(--accent)" fillOpacity={0.1} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
        <Line dataKey="invested" type="stepAfter" stroke="var(--text-muted)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
