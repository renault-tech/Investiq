"use client";

import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Coins } from "lucide-react";
import { formatBRLCompact } from "@/components/charts/chartTheme";
import { EmptyState } from "@/components/ui/EmptyState";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { useMask } from "@/hooks/useMask";
import { monthLabel } from "@/lib/dates";
import { getPortfolioIncome } from "@/lib/income-api";
import { formatBRL } from "@/lib/money";
import { formatPercent } from "@/lib/number-format";

const TICK = { fontSize: 12, fill: "var(--text-muted)" };

/** Dividendos, juros sobre capital e rendimentos recebidos, somando as carteiras
 *  que estão na tela. */
export function IncomePanel({ portfolioIds }: { portfolioIds: string[] }) {
  const mask = useMask();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(String(thisYear));
  const queries = useQueries({ queries: portfolioIds.map((id) => ({ queryKey: ["portfolio-income", id, Number(year)], queryFn: () => getPortfolioIncome(id, Number(year)), staleTime: 60_000 })) });
  const data = queries.flatMap((q) => (q.data ? [q.data] : []));

  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, amount: data.reduce((s, d) => s + (d.monthly_series.find((p) => p.month === month)?.amount ?? 0), 0) };
  });
  const total = months.reduce((s, m) => s + m.amount, 0);
  const assets = new Map<string, { total: number; cost: number }>();
  for (const a of data.flatMap((d) => d.by_asset)) {
    if (a.total_12m <= 0) continue;
    const row = assets.get(a.ticker) ?? { total: 0, cost: 0 };
    // O custo volta da própria taxa, para poder somar carteiras diferentes.
    row.total += a.total_12m;
    row.cost += a.yield_on_cost > 0 ? a.total_12m / a.yield_on_cost : 0;
    assets.set(a.ticker, row);
  }
  const byAsset = [...assets].sort((a, b) => b[1].total - a[1].total);
  const loading = queries.some((q) => q.isLoading);

  return (
    <div className="@container">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold">Proventos</h2>
        <Segmented ariaLabel="Ano" value={year} onChange={setYear} options={[thisYear - 1, thisYear].map((y) => ({ value: String(y), label: String(y) }))} />
      </div>
      {loading ? <Skeleton className="h-56 mt-4" /> : total === 0 && byAsset.length === 0 ? (
        <div className="py-6"><EmptyState size="sm" icon={Coins} title={`Nenhum provento em ${year}`} description="Lance dividendos e rendimentos pelo menu de cada ativo." /></div>
      ) : (
        <div className="grid gap-x-8 gap-y-5 mt-2 @2xl:grid-cols-[1.5fr_1fr]">
          <div>
          <p className="text-[22px] font-semibold tracking-[-.02em] tabular-nums">{mask(formatBRL(total))}</p>
          <div className="h-[220px] mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--grid-line)" vertical={false} />
                <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m, { short: true }).slice(0, 3)} tick={TICK} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={6} />
                <YAxis tickFormatter={(v: number) => mask(formatBRLCompact(v).replace(/ /g, "\u00a0"))} tick={TICK} tickLine={false} axisLine={false} width={64} tickCount={4} />
                <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload }) => {
                  const p = active ? (payload?.[0]?.payload as { month: string; amount: number } | undefined) : undefined;
                  return p ? <div className="glass-pop rounded-[12px] px-3.5 py-2.5 text-[12.5px]"><span className="text-[var(--text-secondary)]">{monthLabel(p.month, { year: "always" })}</span><b className="block font-semibold tabular-nums">{mask(formatBRL(p.amount))}</b></div> : null;
                }} />
                <Bar dataKey="amount" fill="var(--accent)" maxBarSize={22} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          </div>
          {byAsset.length > 0 && (
            <div>
              <p className="text-[12.5px] text-[var(--text-secondary)]">Últimos 12 meses, e quanto isso rendeu sobre o que você pagou</p>
              <ul className="mt-1 divide-y divide-[var(--border)]">
                {byAsset.slice(0, 6).map(([ticker, a]) => (
                  <li key={ticker} className="flex items-center gap-3 py-2 text-[13.5px] tabular-nums">
                    <span className="flex-1 font-medium">{ticker}</span>
                    <span>{mask(formatBRL(a.total))}</span>
                    <span className="w-14 text-right text-[var(--text-secondary)]">{a.cost > 0 ? formatPercent((a.total / a.cost) * 100, 1) : ""}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
