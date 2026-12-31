"use client";

import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ForecastMonth } from "@/lib/forecast-api";
import { axisTicks, formatBRLCompact } from "@/components/charts/chartTheme";
import { useMask } from "@/hooks/useMask";
import { monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

const TICK = { fontSize: 12, fill: "var(--text-muted)" };
const nb = (s: string) => s.replace(/ /g, "\u00a0");

/** Saldo no fim de cada mês; embaixo, o que entra e o que sai. Os dois não
 *  dividem o mesmo eixo: perto do saldo, o movimento do mês some. */
export function ForecastChart({ months, negativeFrom }: { months: ForecastMonth[]; negativeFrom: string | null }) {
  const mask = useMask();
  const money = (v: number) => mask(formatBRL(v));
  const data = months.map((m) => ({
    month: m.month,
    income: Number(m.committed_income) + Number(m.estimated_income),
    expense: Number(m.committed_expense) + Number(m.estimated_expense),
    balance: Number(m.balance_realistic),
    estimatedIncome: Number(m.estimated_income),
    estimatedExpense: Number(m.estimated_expense),
  }));
  const hasNegative = data.some((d) => d.balance < 0);
  const color = hasNegative ? "var(--danger)" : "var(--accent)";
  const ticks = axisTicks([0, ...data.map((d) => d.balance)]);
  const step = data.length > 8 ? 2 : 1;

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid-line)" vertical={false} />
            <XAxis dataKey="month" tick={false} tickLine={false} axisLine={{ stroke: "var(--border)" }} height={1} scale="band" />
            <YAxis tickFormatter={(v: number) => mask(nb(formatBRLCompact(v)))} tick={TICK} tickLine={false} axisLine={false} width={74} domain={[ticks[0], ticks[ticks.length - 1]]} ticks={ticks} />
            {hasNegative && <ReferenceLine y={0} stroke="var(--border-strong)" />}
            {negativeFrom && <ReferenceLine x={negativeFrom} stroke="var(--danger)" strokeDasharray="4 3" />}
            <Tooltip
              cursor={{ stroke: "var(--border-strong)" }}
              content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
                if (!p) return null;
                const line = (label: string, value: number, note?: number) => (
                  <div className="flex justify-between gap-6">
                    <span className="text-[var(--text-secondary)]">{label}{note ? <span className="block text-[12px] text-[var(--text-muted)]">{money(note)} estimados</span> : null}</span>
                    <span className="tabular-nums font-medium">{money(value)}</span>
                  </div>
                );
                return (
                  <div className="glass-pop rounded-[12px] px-3.5 py-2.5 text-[12.5px] flex flex-col gap-1.5">
                    <b className="font-semibold">{monthLabel(p.month)}</b>
                    {line("Entradas", p.income, p.estimatedIncome)}
                    {line("Saídas", p.expense, p.estimatedExpense)}
                    {line("Saldo no fim do mês", p.balance)}
                  </div>
                );
              }}
            />
            <Area type="monotone" dataKey="balance" stroke={color} strokeWidth={2.25} fill={color} fillOpacity={0.1} dot={{ r: 4, fill: color, stroke: "var(--background)", strokeWidth: 2, fillOpacity: 1 }} activeDot={{ r: 5 }} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="flex pt-2.5 pl-[74px] pr-2 text-[12.5px] tabular-nums" aria-hidden>
        {data.map((d, i) => (
          <div key={d.month} className={`flex-1 min-w-0 text-center whitespace-nowrap ${i % step ? "invisible lg:visible" : ""}`}>
            <div className="text-[var(--text-primary)]">{monthLabel(d.month, { short: true })}</div>
            <div className="hidden sm:block text-[var(--accent)]">+{mask(nb(formatBRLCompact(d.income)))}</div>
            <div className="hidden sm:block text-[var(--text-secondary)]">−{mask(nb(formatBRLCompact(d.expense)))}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
