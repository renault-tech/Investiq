"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Check, MoreHorizontal, Pencil, Plus, Target, Trash2 } from "lucide-react";
import { useAnalytics } from "@/hooks/useAnalytics";
import { useDashboardLayout, type DashboardCardSpec } from "@/hooks/useDashboardLayout";
import { useDeleteGoal, useGoals } from "@/hooks/useGoals";
import { useMask } from "@/hooks/useMask";
import { usePortfolioSummary } from "@/hooks/usePortfolioSummary";
import { formatBR } from "@/lib/dates";
import { monthlyNeeded, monthsLeft, remainingOf } from "@/lib/goal-plan";
import type { Goal } from "@/lib/goals-api";
import { formatBRL } from "@/lib/money";
import { CONSOLIDATED_ID } from "@/lib/portfolio-api";
import { useUIStore } from "@/store/useUIStore";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { CustomizeBar } from "@/components/ui/CustomizeBar";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Menu, MenuItem } from "@/components/ui/Menu";
import { Skeleton } from "@/components/ui/Skeleton";
import { ContributeModal, GoalModal } from "./GoalModal";
import { RiskProfileCard } from "./RiskProfileCard";

const WealthSimulator = dynamic(() => import("./WealthSimulator").then((m) => m.WealthSimulator), { ssr: false, loading: () => <Skeleton className="h-full min-h-72" /> });

const CARDS: DashboardCardSpec[] = [
  { id: "goals", label: "Metas", defaultSpan: 8, minSpan: 6 },
  { id: "month", label: "Quanto guardar por mês", defaultSpan: 4, minSpan: 3 },
  { id: "simulator", label: "Viver da carteira", defaultSpan: 8, minSpan: 6 },
  { id: "risk", label: "Seu perfil", defaultSpan: 4, minSpan: 3 },
];
type Dialog = { kind: "new" } | { kind: "edit" | "save" | "delete"; goal: Goal } | null;

function deadline(goal: Goal): { text: string; late?: boolean } {
  if (goal.is_complete) return { text: "Concluída" };
  if (!goal.target_date) return { text: "Sem prazo" };
  const date = goal.target_date.slice(0, 10);
  const months = monthsLeft(date);
  if (months === 0) return { text: `O prazo era ${formatBR(date)}`, late: true };
  return { text: `${months} ${months === 1 ? "mês" : "meses"}, até ${formatBR(date)}` };
}

export function GoalsClient() {
  const mask = useMask();
  const money = (v: number) => mask(formatBRL(v));
  const customize = useUIStore((s) => s.customize);
  const layout = useDashboardLayout("goals", CARDS);
  const { data: all = [], isLoading } = useGoals();
  const { data: analytics } = useAnalytics(6);
  const { data: portfolio } = usePortfolioSummary(CONSOLIDATED_ID);
  const remove = useDeleteGoal();
  const [dialog, setDialog] = useState<Dialog>(null);

  const goals = all.filter((g) => !g.is_archived).sort((a, b) => Number(a.is_complete) - Number(b.is_complete) || (a.target_date ?? "9999").localeCompare(b.target_date ?? "9999"));
  // Mês corrente fica fora: o salário pode ainda não ter entrado.
  const closed = (analytics?.savings_series ?? []).slice(0, -1).filter((m) => m.income > 0 || m.expense > 0);
  const average = (pick: (m: (typeof closed)[number]) => number) => (closed.length ? closed.reduce((s, m) => s + pick(m), 0) / closed.length : 0);
  const averageSaving = average((m) => m.income - m.expense);
  const averageExpense = average((m) => m.expense);

  const plan = goals.map((goal) => ({ goal, amount: monthlyNeeded(goal) })).filter((p): p is { goal: Goal; amount: number } => p.amount !== null && p.amount > 0);
  const needed = plan.reduce((s, p) => s + p.amount, 0);
  const slack = averageSaving - needed;

  const card = (id: string, delay: number) => ({
    id, delay, customize,
    label: layout.specById[id]?.label ?? id, span: layout.spanOf(id), minSpan: layout.specById[id]?.minSpan,
    dragged: layout.dragged, onDragStart: layout.handleDragStart, onDrop: layout.handleDrop,
    onHide: layout.hide, onSpanChange: layout.setSpan, order: layout.order.indexOf(id),
  });
  const on = (id: string) => !layout.isHidden(id);
  const close = () => setDialog(null);

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      {customize && <CustomizeBar hidden={layout.hiddenCards} onRestore={layout.restore} onReset={layout.reset} />}
      <div className="responsive-grid-12 grid gap-4" style={{ gridTemplateColumns: "repeat(12,1fr)" }}>
        {on("goals") && (
          <DashboardCard {...card("goals", 0)}>
            <div className="flex items-center justify-between gap-3 mb-2">
              <h2 className="text-[14px] font-semibold">Suas metas</h2>
              <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: "new" })}><Plus size={15} aria-hidden /> Nova meta</Button>
            </div>
            {isLoading ? <div className="flex flex-col gap-3 mt-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div> : goals.length === 0 ? (
              <div className="py-10"><EmptyState icon={Target} title="Nenhuma meta ainda" description="Dê nome, valor e prazo. O app mostra quanto guardar por mês para chegar lá." action={<Button onClick={() => setDialog({ kind: "new" })}>Criar meta</Button>} /></div>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {goals.map((g) => {
                  const due = deadline(g);
                  const monthly = monthlyNeeded(g);
                  return (
                    <li key={g.id} className="py-4">
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2"><span className="text-[14.5px] font-medium truncate">{g.name}</span>{g.is_complete && <Check size={16} className="text-[var(--accent)]" aria-hidden />}</div>
                          <div className={`text-[12.5px] mt-0.5 ${due.late ? "text-[var(--danger)]" : "text-[var(--text-muted)]"}`}>{due.text}</div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="text-[14.5px] font-medium">{money(g.current_amount)}</div>
                          <div className="text-[12.5px] text-[var(--text-muted)]">de {money(g.target_amount)}</div>
                        </div>
                        <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: "save", goal: g })} className="hidden sm:inline-flex">Guardar</Button>
                        <Menu trigger={<button type="button" aria-label={`Opções de ${g.name}`} className="w-9 h-9 -mr-2 rounded-[9px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"><MoreHorizontal size={17} /></button>}>
                          <MenuItem icon={Plus} onSelect={() => setDialog({ kind: "save", goal: g })}>Guardar ou retirar</MenuItem>
                          <MenuItem icon={Pencil} onSelect={() => setDialog({ kind: "edit", goal: g })}>Editar meta</MenuItem>
                          <MenuItem icon={Trash2} danger onSelect={() => setDialog({ kind: "delete", goal: g })}>Excluir meta</MenuItem>
                        </Menu>
                      </div>
                      <div className="flex items-center gap-3 mt-3">
                        <div className="flex-1 h-2 rounded-full bg-[var(--surface-3)] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.min(100, g.pct_complete * 100)}%`, background: g.color ?? "var(--accent)" }} /></div>
                        <span className="text-[12.5px] tabular-nums w-10 text-right">{Math.floor(g.pct_complete * 100)}%</span>
                      </div>
                      {!g.is_complete && <p className="text-[12.5px] text-[var(--text-secondary)] mt-2">Faltam {money(remainingOf(g))}{monthly !== null && <>, ou <b className="font-medium text-[var(--text-primary)] tabular-nums">{money(monthly)}</b> por mês</>}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </DashboardCard>
        )}

        {on("month") && (
          <DashboardCard {...card("month", 0.03)}>
            <h2 className="text-[13px] text-[var(--text-secondary)]">Para cumprir os prazos</h2>
            {plan.length === 0 ? <p className="text-[13.5px] text-[var(--text-secondary)] mt-3">Coloque um prazo nas metas para ver aqui quanto separar por mês.</p> : (
              <>
                <p className="text-[28px] font-semibold tracking-[-.03em] tabular-nums mt-0.5">{money(needed)}<span className="text-[14px] font-normal tracking-normal text-[var(--text-secondary)]"> por mês</span></p>
                <ul className="mt-4 divide-y divide-[var(--border)]">
                  {plan.map((p) => <li key={p.goal.id} className="flex justify-between gap-3 py-2.5 text-[13.5px]"><span className="truncate">{p.goal.name}</span><span className="tabular-nums font-medium">{money(p.amount)}</span></li>)}
                </ul>
                {closed.length > 0 && (
                  <div className="mt-4 rounded-[12px] bg-[var(--surface-2)] px-4 py-3 text-[13px]">
                    <div className="flex justify-between gap-3"><span className="text-[var(--text-secondary)]">Sobra média sua</span><span className="tabular-nums">{money(averageSaving)}</span></div>
                    <p className={`mt-1.5 font-medium ${slack >= 0 ? "text-[var(--accent)]" : "text-[var(--warning)]"}`}>{slack >= 0 ? `Cabe, e ainda ficam ${money(slack)}.` : `Faltam ${money(-slack)} por mês. Estique um prazo ou reduza um valor.`}</p>
                  </div>
                )}
              </>
            )}
          </DashboardCard>
        )}

        {on("simulator") && analytics && portfolio && <DashboardCard {...card("simulator", 0.06)}><WealthSimulator invested={portfolio.total_market_value_brl} averageSaving={averageSaving} averageExpense={averageExpense} /></DashboardCard>}
        {on("risk") && <DashboardCard {...card("risk", 0.09)}><RiskProfileCard allocation={portfolio?.allocation_by_type ?? []} /></DashboardCard>}
      </div>

      {(dialog?.kind === "new" || dialog?.kind === "edit") && <GoalModal goal={dialog.kind === "edit" ? dialog.goal : undefined} taken={goals.map((g) => g.name)} onClose={close} />}
      {dialog?.kind === "save" && <ContributeModal goal={dialog.goal} suggestion={monthlyNeeded(dialog.goal)} onClose={close} />}
      {dialog?.kind === "delete" && (
        <ConfirmModal title="Excluir meta" confirmLabel="Excluir meta" isPending={remove.isPending} onClose={close} onConfirm={() => remove.mutate(dialog.goal.id, { onSuccess: close })}
          message={<>A meta <b className="text-[var(--text-primary)]">{dialog.goal.name}</b> e o registro de {money(dialog.goal.current_amount)} guardados serão apagados. O saldo das contas não muda.</>} />
      )}
    </div>
  );
}
