"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ChartColumn } from "lucide-react";
import { useAnalytics } from "@/hooks/useAnalytics";
import { useMask } from "@/hooks/useMask";
import type { CategoryTrend } from "@/lib/analytics-api";
import { formatBRL } from "@/lib/money";
import { formatDecimal } from "@/lib/number-format";
import { useFinanceScopeStore } from "@/store/useFinanceScopeStore";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Panel } from "@/components/ui/Panel";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { AccountsBar } from "./AccountsBar";
import { CategoryMonths } from "./CategoryMonths";

const IncomeExpenseChart = dynamic(() => import("./IncomeExpenseChart").then((m) => m.IncomeExpenseChart), { ssr: false, loading: () => <Skeleton className="h-full" /> });

type Horizon = "3" | "6" | "12";

function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-[var(--text-secondary)]">{label}</div>
      <div className="text-[clamp(18px,1.5vw,24px)] font-semibold tracking-[-.02em] tabular-nums mt-0.5" style={{ color: tone }}>{value}</div>
      {note && <div className="text-[12.5px] text-[var(--text-muted)]">{note}</div>}
    </div>
  );
}

/** O que saiu do costume neste mês, do maior desvio em reais para o menor. */
function Changes({ trends }: { trends: CategoryTrend[] }) {
  const mask = useMask();
  const rows = trends
    .map((t) => ({ ...t, diff: t.current_amount - t.baseline_median }))
    .filter((t) => Math.abs(t.diff) >= 1)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 7);
  if (rows.length === 0) return <p className="text-[13.5px] text-[var(--text-secondary)] py-8">Nada fora do costume este mês.</p>;
  const max = Math.max(...rows.map((r) => Math.abs(r.diff)));
  return (
    <ul className="flex flex-col gap-3.5">
      {rows.map((t) => {
        const more = t.diff > 0;
        return (
          <li key={t.category_id ?? "none"}>
            <div className="flex items-baseline gap-2 text-[13.5px]">
              <span className="flex-1 min-w-0 truncate">{t.category_name}</span>
              <span className={`tabular-nums font-medium ${more ? "text-[var(--danger)]" : "text-[var(--accent)]"}`}>{more ? "+" : "−"}{mask(formatBRL(Math.abs(t.diff)))}</span>
            </div>
            <div className="h-1 rounded-full bg-[var(--surface-3)] mt-1.5"><div className="h-full rounded-full" style={{ width: `${Math.max(2, (Math.abs(t.diff) / max) * 100)}%`, background: more ? "var(--danger)" : "var(--accent)" }} /></div>
            <div className="text-[12.5px] text-[var(--text-muted)] mt-1 tabular-nums">{mask(formatBRL(t.current_amount))} agora, {t.baseline_median > 0 ? `${mask(formatBRL(t.baseline_median))} de costume` : "nada de costume"}</div>
          </li>
        );
      })}
    </ul>
  );
}

export function AnalyticsClient() {
  const mask = useMask();
  const [horizon, setHorizon] = useState<Horizon>("6");
  const accountId = useFinanceScopeStore((s) => s.activeAccountId);
  const holder = useFinanceScopeStore((s) => s.holder);
  const { data, isLoading, isError, refetch } = useAnalytics(Number(horizon), accountId, holder || undefined);

  const series = data?.savings_series ?? [];
  const income = series.reduce((s, m) => s + m.income, 0);
  const expense = series.reduce((s, m) => s + m.expense, 0);
  const saved = income > 0 ? (income - expense) / income : null;
  const money = (v: number) => mask(formatBRL(v));
  const empty = !!data && income === 0 && expense === 0;

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[min(100%,420px)]"><AccountsBar /></div>
        <Segmented ariaLabel="Período da análise" value={horizon} onChange={setHorizon} options={[{ value: "3", label: "3 meses" }, { value: "6", label: "6 meses" }, { value: "12", label: "1 ano" }]} />
      </div>

      {isError ? <Panel><ErrorState title="Não foi possível carregar a análise." onRetry={refetch} /></Panel> : isLoading || !data ? (
        <><Skeleton className="h-[108px] rounded-[var(--radius-card)]" /><Skeleton className="h-[400px] rounded-[var(--radius-card)]" /></>
      ) : empty ? (
        <Panel><EmptyState icon={ChartColumn} title="Ainda não há o que analisar" description="Lance ou importe pelo menos um mês de movimento e a comparação aparece aqui." /></Panel>
      ) : (
        <>
          <Panel>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-x-6 gap-y-5">
              <Stat label="Gasto médio por mês" value={money(data.burn_rate)} note="últimos 3 meses fechados" />
              <Stat label="Sobra da renda" value={saved === null ? "Sem receita" : `${Math.round(saved * 100)}%`} note={saved === null ? undefined : `${money(Math.abs(income - expense))} no período`} tone={saved !== null && saved < 0 ? "var(--danger)" : undefined} />
              <Stat label="O saldo paga" value={data.runway_months === null ? "Sem gastos" : `${formatDecimal(data.runway_months, 1)} meses`} note="de contas, sem nenhuma entrada" />
              <Stat label="Receitas" value={money(income)} note="no período" />
              <Stat label="Despesas" value={money(expense)} note="no período" />
            </div>
          </Panel>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel
              title="Receitas e despesas"
              aside={<span className="flex gap-4">
                <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px] bg-[var(--accent)]" aria-hidden />Receitas</span>
                <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px] bg-[var(--text-muted)]" aria-hidden />Despesas</span>
              </span>}
            >
              <div className="h-[340px]"><IncomeExpenseChart series={series} /></div>
              <p className="text-[12.5px] text-[var(--text-muted)] mt-3">A porcentagem é quanto sobrou da renda em cada mês.</p>
            </Panel>
            <Panel title="O que mudou este mês"><Changes trends={data.category_trends} /></Panel>
          </div>

          <Panel title="Categorias mês a mês"><CategoryMonths months={data.months} rows={data.category_matrix} /></Panel>
        </>
      )}
    </div>
  );
}
