"use client";

import dynamic from "next/dynamic";
import type { FinanceTransaction } from "@/lib/finance-api";
import { useBudgets } from "@/hooks/useBudgets";
import { useMask } from "@/hooks/useMask";
import { Skeleton } from "@/components/ui/Skeleton";
import { addMonths, monthLabel, todayISO } from "@/lib/dates";
import { monthOutlook } from "@/lib/month-outlook";
import { spendingPace } from "@/lib/spending-pace";
import { formatBRL } from "@/lib/money";

const SpendingPaceChart = dynamic(() => import("./SpendingPaceChart").then((m) => m.SpendingPaceChart), { ssr: false });

const hatch = "repeating-linear-gradient(135deg, var(--text-secondary) 0 3px, transparent 3px 7px)";

function Figure({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-[var(--text-secondary)]">{label}</div>
      <div className="text-[clamp(19px,1.5vw,25px)] font-semibold tracking-[-.02em] tabular-nums mt-0.5 whitespace-nowrap" style={{ color: tone }}>{value}</div>
      {note && <div className="text-[12.5px] text-[var(--text-muted)] tabular-nums">{note}</div>}
    </div>
  );
}

/** O mês numa olhada: o que entrou, o que saiu, o que falta e como deve fechar.
 *  A barra tem uma régua só (a receita ou o gasto previsto, o que for maior). */
export function MonthSummary({ transactions, previous, month, isLoading, onShowPending }: {
  transactions: FinanceTransaction[]; previous: FinanceTransaction[]; month: string; isLoading: boolean; onShowPending: () => void;
}) {
  const mask = useMask();
  const { data: budgets = [] } = useBudgets();
  const money = (v: number) => mask(formatBRL(v));

  if (isLoading) return <Skeleton className="h-[340px]" />;

  const o = monthOutlook(transactions, month);
  const income = o.income + o.incomePending;
  const pace = o.pacePerDay * o.daysLeft;
  const left = income - o.projected;
  const scale = Math.max(income, o.projected, 1);
  const width = (v: number) => `${(v / scale) * 100}%`;
  const open = transactions.filter((t) => t.transaction_type === "expense" && !t.is_paid).length;
  const budget = budgets.reduce((s, b) => s + Number(b.amount), 0);
  const budgetSpent = budgets.reduce((s, b) => s + Number(b.spent), 0);

  const today = todayISO();
  const before = addMonths(month, -1);
  const points = spendingPace(transactions, previous, month, today);
  const now = points.findLast((p) => p.current !== null);
  const gap = now && previous.length > 0 ? now.current! - (now.previous ?? points.findLast((p) => p.previous !== null)?.previous ?? 0) : null;

  return (
    <div className="h-full flex flex-col">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-x-4 gap-y-4">
        <Figure label="Entrou" value={money(o.income)} note={o.incomePending > 0 ? `+ ${money(o.incomePending)} a receber` : undefined} />
        <Figure label="Saiu" value={money(o.paid)} />
        <div className="min-w-0">
          <Figure label="Falta pagar" value={money(o.pending)} tone={o.pending > 0 ? "var(--warning)" : undefined} />
          {open > 0 && (
            <button onClick={onShowPending} className="text-[12.5px] text-[var(--accent)] hover:underline min-h-6">
              Ver {open} {open === 1 ? "conta" : "contas"}
            </button>
          )}
        </div>
        <Figure
          label={o.phase === "past" ? "Resultado do mês" : left >= 0 ? "Deve sobrar" : "Deve faltar"}
          value={money(Math.abs(left))}
          tone={left < 0 ? "var(--danger)" : "var(--accent)"}
          note={o.phase === "past" && left < 0 ? "gastou mais do que entrou" : undefined}
        />
      </div>

      <div className="mt-6">
        <div
          className="relative h-3.5 rounded-[5px] bg-[var(--surface-3)] flex gap-[2px]"
          role="img"
          aria-label={`Despesas: ${formatBRL(o.paid)} pagas, ${formatBRL(o.pending)} em aberto${pace > 0 ? ` e ${formatBRL(pace)} pelo ritmo de gastos` : ""}. Receitas: ${formatBRL(income)}.`}
        >
          {o.paid > 0 && <span className="h-full rounded-l-[5px] last-of-type:rounded-r-[5px] bg-[var(--text-secondary)]" style={{ width: width(o.paid) }} title={`Pago: ${money(o.paid)}`} />}
          {o.pending > 0 && <span className="h-full" style={{ width: width(o.pending), backgroundImage: hatch }} title={`Em aberto: ${money(o.pending)}`} />}
          {pace > 0 && <span className="h-full rounded-r-[5px] bg-[var(--text-secondary)] opacity-30" style={{ width: width(pace) }} title={`Pelo ritmo de gastos: ${money(pace)}`} />}
          {income > 0 && <span className="absolute -top-1.5 -bottom-1.5 w-[2px] rounded bg-[var(--accent)]" style={{ left: `calc(${width(income)} - 1px)` }} title={`Receitas do mês: ${money(income)}`} />}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-[12.5px] text-[var(--text-secondary)]">
          <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px] bg-[var(--text-secondary)]" aria-hidden />Pago</span>
          <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundImage: hatch }} aria-hidden />Em aberto</span>
          {pace > 0 && <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px] bg-[var(--text-secondary)] opacity-30" aria-hidden />Gasto do dia a dia até o fim do mês</span>}
          <span className="flex items-center gap-1.5"><i className="w-[2px] h-3.5 bg-[var(--accent)]" aria-hidden />Receitas</span>
        </div>
      </div>

      <div className="mt-6 pt-4 border-t border-[var(--border)] flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-[13px] font-medium">Despesas ao longo do mês</h3>
        <span className="flex gap-4 text-[12.5px] text-[var(--text-secondary)]">
          <span className="flex items-center gap-1.5"><i className="w-4 h-[2px] rounded bg-[var(--accent)]" aria-hidden />{monthLabel(month)}</span>
          <span className="flex items-center gap-1.5"><i className="w-4 h-[2px] rounded bg-[var(--border-strong)]" aria-hidden />{monthLabel(before)}</span>
        </span>
      </div>
      <div className="flex-1 min-h-[150px] mt-2"><SpendingPaceChart points={points} month={month} previousMonth={before} /></div>

      <p className="pt-3 text-[13px] text-[var(--text-secondary)] leading-relaxed">
        {gap !== null && Math.abs(gap) >= 1 && <>{o.phase === "current" ? "Até hoje foram " : "Foram "}<b className="font-semibold text-[var(--text-primary)] tabular-nums">{money(Math.abs(gap))}</b> {gap > 0 ? "a mais" : "a menos"} que em {monthLabel(before)}{o.phase === "current" ? " no mesmo dia" : ""}. </>}
        {o.phase === "current" && pace > 0 && <>Fora contas fixas e cartão, a média é de {money(o.pacePerDay)} por dia. </>}
        {o.phase === "future" && "Só entra aqui o que já está lançado: contas fixas, parcelas e faturas. "}
        {budget > 0 && o.phase === "current" && <>Dos orçamentos, já foram {money(budgetSpent)} de {money(budget)}.</>}
      </p>
    </div>
  );
}
