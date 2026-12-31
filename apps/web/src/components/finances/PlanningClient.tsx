"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { TrendingUp } from "lucide-react";
import { useForecast } from "@/hooks/useForecast";
import { useCategories } from "@/hooks/useFinance";
import { useMask } from "@/hooks/useMask";
import { useFinanceScopeStore } from "@/store/useFinanceScopeStore";
import { monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Panel } from "@/components/ui/Panel";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { AccountsBar } from "./AccountsBar";
import { BudgetsSection } from "./BudgetsSection";

const ForecastChart = dynamic(() => import("./ForecastChart").then((m) => m.ForecastChart), { ssr: false, loading: () => <Skeleton className="h-full" /> });

type Horizon = "3" | "6" | "12";

function Stat({ label, value, note, danger }: { label: string; value: string; note?: string; danger?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-[var(--text-secondary)]">{label}</div>
      <div className={`text-[clamp(18px,1.5vw,24px)] font-semibold tracking-[-.02em] tabular-nums mt-0.5 ${danger ? "text-[var(--danger)]" : ""}`}>{value}</div>
      {note && <div className="text-[12.5px] text-[var(--text-muted)]">{note}</div>}
    </div>
  );
}

export function PlanningClient() {
  const mask = useMask();
  const [horizon, setHorizon] = useState<Horizon>("6");
  const holder = useFinanceScopeStore((s) => s.holder);
  const accountId = useFinanceScopeStore((s) => s.activeAccountId);
  const { data: categories = [] } = useCategories();
  const { data: forecast, isLoading, isError, refetch } = useForecast(Number(horizon), accountId, holder || undefined);

  const months = forecast?.months ?? [];
  const last = months.at(-1);
  const worst = months.reduce<(typeof months)[number] | undefined>((w, m) => (!w || Number(m.balance_realistic) < Number(w.balance_realistic) ? m : w), undefined);
  const money = (v: unknown) => mask(formatBRL(Number(v)));
  const estimated = months.some((m) => Number(m.estimated_income) > 0 || Number(m.estimated_expense) > 0);

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <AccountsBar />

      <Panel
        title="Saldo dos próximos meses"
        aside={<Segmented ariaLabel="Quantos meses à frente" value={horizon} onChange={setHorizon} options={[{ value: "3", label: "3 meses" }, { value: "6", label: "6 meses" }, { value: "12", label: "1 ano" }]} />}
      >
        {isError ? <ErrorState title="Não foi possível calcular os próximos meses." onRetry={refetch} /> : isLoading ? <Skeleton className="h-[420px]" /> : !last ? (
          <EmptyState icon={TrendingUp} title="Ainda não há o que projetar" description="Lance contas fixas, salário ou parcelas e os próximos meses aparecem aqui." />
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pb-5 mb-5 border-b border-[var(--border)]">
              <Stat label="Saldo hoje" value={money(forecast?.current_balance)} />
              <Stat label={`Em ${monthLabel(last.month)}`} value={money(last.balance_realistic)} danger={Number(last.balance_realistic) < 0} note={estimated ? "com o gasto de um mês comum" : undefined} />
              <Stat label="Só com o que já está lançado" value={money(last.balance_committed)} danger={Number(last.balance_committed) < 0} />
              {worst && <Stat label="Mês mais apertado" value={money(worst.balance_realistic)} note={monthLabel(worst.month)} danger={Number(worst.balance_realistic) < 0} />}
            </div>
            {forecast?.negative_from && (
              <p className="mb-4 px-3.5 py-2.5 rounded-[11px] text-[13px] text-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)]">
                Nesse ritmo, o saldo fica negativo em {monthLabel(forecast.negative_from)}.
              </p>
            )}
            <div className="h-[320px]"><ForecastChart months={months} negativeFrom={forecast?.negative_from ?? null} /></div>
          </>
        )}
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        {months.length > 0 && (
          <Panel title="Mês a mês">
            <div className="overflow-x-auto">
              <table className="density-table w-full text-[13.5px] min-w-[600px]">
                <thead>
                  <tr className="text-[12.5px] text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="py-2 text-left font-medium">Mês</th>
                    <th className="py-2 text-right font-medium">Entradas lançadas</th>
                    <th className="py-2 text-right font-medium">Saídas lançadas</th>
                    <th className="py-2 text-right font-medium">Gasto estimado</th>
                    <th className="py-2 text-right font-medium">Saldo</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {months.map((m) => (
                    <tr key={m.month} className="border-b border-[var(--border)] last:border-0">
                      <td className="py-2.5">{monthLabel(m.month)}</td>
                      <td className="py-2.5 text-right">{money(m.committed_income)}</td>
                      <td className="py-2.5 text-right">{money(m.committed_expense)}</td>
                      <td className="py-2.5 text-right text-[var(--text-secondary)]">{money(m.estimated_expense)}</td>
                      <td className={`py-2.5 text-right font-semibold ${Number(m.balance_realistic) < 0 ? "text-[var(--danger)]" : ""}`}>{money(m.balance_realistic)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}
        <Panel><BudgetsSection categories={categories} /></Panel>
      </div>
    </div>
  );
}
