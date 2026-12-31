"use client";

import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useMask } from "@/hooks/useMask";
import { axisTicks, formatBRLCompact } from "@/components/charts/chartTheme";
import { monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { PacePoint } from "@/lib/spending-pace";

const TICK = { fontSize: 12, fill: "var(--text-muted)" };

export function SpendingPaceChart({ points, month, previousMonth }: { points: PacePoint[]; month: string; previousMonth: string }) {
  const mask = useMask();
  const row = (label: string, value: number | null) => value === null ? null : (
    <div className="flex justify-between gap-6"><span className="text-[var(--text-secondary)]">{label}</span><span className="tabular-nums font-medium">{mask(formatBRL(value))}</span></div>
  );
  const ticks = axisTicks([0, ...points.flatMap((p) => [p.current, p.ahead, p.previous].filter((v): v is number => v !== null))]);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={points} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
        <XAxis dataKey="day" tick={TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} ticks={[1, 5, 10, 15, 20, 25, 30]} />
        <YAxis tickFormatter={(v: number) => mask(formatBRLCompact(v).replace(/ /g, "\u00a0"))} tick={TICK} tickLine={false} axisLine={false} width={66} ticks={ticks} domain={[ticks[0], ticks[ticks.length - 1]]} />
        <Tooltip
          cursor={{ stroke: "var(--border-strong)" }}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as PacePoint | undefined) : undefined;
            if (!p) return null;
            return (
              <div className="glass-pop rounded-[12px] px-3.5 py-2.5 text-[12.5px] flex flex-col gap-1">
                <b className="font-semibold">Até o dia {p.day}</b>
                {row(monthLabel(month), p.current ?? p.ahead)}
                {row(monthLabel(previousMonth), p.previous)}
              </div>
            );
          }}
        />
        <Line dataKey="previous" type="linear" stroke="var(--border-strong)" strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line dataKey="ahead" type="linear" stroke="var(--accent)" strokeWidth={2} strokeDasharray="3 4" dot={false} isAnimationActive={false} />
        <Line dataKey="current" type="linear" stroke="var(--accent)" strokeWidth={2.25} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
