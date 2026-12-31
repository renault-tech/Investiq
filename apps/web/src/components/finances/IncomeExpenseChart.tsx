"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SavingsPoint } from "@/lib/analytics-api";
import { formatBRLCompact } from "@/components/charts/chartTheme";
import { useMask } from "@/hooks/useMask";
import { monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

const TICK = { fontSize: 12, fill: "var(--text-muted)" };
const nb = (s: string) => s.replace(/ /g, "\u00a0");
const percent = (rate: number | null) => (rate === null ? "sem receita" : `${Math.round(rate * 100)}%`);

/** Receitas e despesas lado a lado; embaixo de cada mês, quanto sobrou da
 *  renda. A porcentagem fica fora do gráfico para não pedir um segundo eixo. */
export function IncomeExpenseChart({ series }: { series: SavingsPoint[] }) {
  const mask = useMask();
  const money = (v: number) => mask(formatBRL(v));
  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={series} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
            <CartesianGrid stroke="var(--grid-line)" vertical={false} />
            <XAxis dataKey="month" tick={false} tickLine={false} axisLine={{ stroke: "var(--border)" }} height={1} />
            <YAxis tickFormatter={(v: number) => mask(nb(formatBRLCompact(v)))} tick={TICK} tickLine={false} axisLine={false} width={70} tickCount={5} />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as SavingsPoint | undefined) : undefined;
                if (!p) return null;
                const line = (label: string, value: string) => (
                  <div className="flex justify-between gap-6"><span className="text-[var(--text-secondary)]">{label}</span><span className="tabular-nums font-medium">{value}</span></div>
                );
                return (
                  <div className="glass-pop rounded-[12px] px-3.5 py-2.5 text-[12.5px] flex flex-col gap-1">
                    <b className="font-semibold">{monthLabel(p.month)}</b>
                    {line("Receitas", money(p.income))}
                    {line("Despesas", money(p.expense))}
                    {line(p.income >= p.expense ? "Sobrou" : "Faltou", money(Math.abs(p.income - p.expense)))}
                  </div>
                );
              }}
            />
            <Bar dataKey="income" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
            <Bar dataKey="expense" fill="var(--text-muted)" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex pt-2.5 pl-[70px] text-[12.5px] tabular-nums">
        {series.map((p, i) => (
          <div key={p.month} className={`flex-1 min-w-0 text-center whitespace-nowrap ${series.length > 7 && i % 2 ? "invisible lg:visible" : ""}`}>
            <div>{monthLabel(p.month, { short: true })}</div>
            <div className={(p.savings_rate ?? 0) < 0 ? "text-[var(--danger)]" : "text-[var(--text-secondary)]"}>{percent(p.savings_rate)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
