"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Pencil, Plus } from "lucide-react";
import { usePayTransaction, useTransactions } from "@/hooks/useFinance";
import { useMask } from "@/hooks/useMask";
import { useHolderScope } from "@/store/useFinanceScopeStore";
import type { FinanceTransaction } from "@/lib/finance-api";
import { buildCalendar, calendarTotals, type CalendarDay } from "@/lib/finance-calendar";
import { addMonths, fromISODate, monthBounds, monthLabel, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { displayName } from "@/lib/transactions";
import { formatBRLCompact } from "@/components/charts/chartTheme";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Panel } from "@/components/ui/Panel";
import { Skeleton } from "@/components/ui/Skeleton";
import { HolderFilter } from "./HolderSelect";
import { MonthStepper } from "./MonthStepper";
import { TransactionModal } from "./TransactionModal";
import { useTransactionDialogs } from "./useTransactionDialogs";

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MAX_CHIPS = 3;

const isLate = (t: FinanceTransaction, day: string, today: string) => !t.is_paid && t.transaction_type === "expense" && day < today;
const dot = (t: FinanceTransaction) => (t.transaction_type === "income" ? "var(--accent)" : t.transaction_type === "transfer" ? "var(--border-strong)" : "var(--danger)");

function longDate(iso: string): string {
  const label = fromISODate(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function Stat({ label, value, note, tone }: { label: string; value: string; note: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-[var(--text-secondary)]">{label}</div>
      <div className="text-[clamp(18px,1.4vw,23px)] font-semibold tracking-[-.02em] tabular-nums mt-0.5" style={{ color: tone }}>{value}</div>
      <div className="text-[12.5px] text-[var(--text-muted)] tabular-nums">{note}</div>
    </div>
  );
}

/** O mês em grade, cada lançamento no dia em que vence. Mesma fonte da lista:
 *  o que se paga aqui aparece pago lá. */
export function CalendarClient() {
  const mask = useMask();
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(today);
  const [adding, setAdding] = useState(false);
  const [holder, setHolder] = useHolderScope();
  const { edit, dialogs } = useTransactionDialogs();
  const pay = usePayTransaction();

  const range = useMemo(() => monthBounds(month), [month]);
  const { data, isLoading, isError, refetch } = useTransactions({ date_from: range.from, date_to: range.to, holder: holder || undefined, per_page: 500 });

  const weeks = useMemo(() => buildCalendar(month, data?.items ?? []), [month, data]);
  const totals = useMemo(() => calendarTotals(weeks, today), [weeks, today]);
  const days = weeks.flat().filter((d) => d.inMonth);
  const selected: CalendarDay | undefined = days.find((d) => d.date === selectedDate) ?? days[0];
  const upcoming = days
    .filter((d) => d.date >= today)
    .flatMap((d) => d.items.filter((t) => !t.is_paid && t.transaction_type !== "transfer").map((t) => ({ day: d, txn: t })))
    .slice(0, 8);
  const money = (v: number) => mask(formatBRL(v));

  const shift = (delta: number) => {
    const next = addMonths(month, delta);
    setMonth(next);
    setSelectedDate(next === today.slice(0, 7) ? today : `${next}-01`);
  };

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <div className="flex items-center gap-2.5 flex-wrap">
        <MonthStepper month={month} onShift={shift} />
        <HolderFilter value={holder} onChange={setHolder} />
      </div>

      <Panel>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Stat label="A receber" value={money(totals.toReceive)} note={`${money(totals.received)} já entraram`} />
          <Stat label="A pagar" value={money(totals.toPay)} note={`${money(totals.paid)} já saíram`} />
          <Stat label="Resultado previsto" value={money(totals.toReceive + totals.received - totals.toPay - totals.paid)} note="entradas menos saídas" />
          <Stat
            label="Atrasado"
            value={totals.overdueCount > 0 ? money(totals.overdue) : "Nada"}
            note={totals.overdueCount > 0 ? `${totals.overdueCount} ${totals.overdueCount === 1 ? "conta vencida" : "contas vencidas"}` : "nenhuma conta vencida"}
            tone={totals.overdueCount > 0 ? "var(--danger)" : undefined}
          />
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px] items-start">
        <Panel className="!p-2 sm:!p-4">
          {isError ? <ErrorState title="Não foi possível carregar o calendário." onRetry={refetch} /> : (
            <div role="grid" aria-label={`Calendário de ${monthLabel(month)}`}>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1.5" role="row">
                {WEEKDAYS.map((w) => <div key={w} role="columnheader" className="px-1 sm:px-2 text-[12.5px] text-[var(--text-muted)]">{w}</div>)}
              </div>
              {isLoading ? <Skeleton className="h-[520px]" /> : weeks.map((week) => (
                <div key={week[0].date} className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1 sm:mb-1.5" role="row">
                  {week.map((day) => {
                    if (!day.inMonth) return <div key={day.date} role="gridcell" aria-hidden className="min-h-[60px] md:min-h-[112px]" />;
                    const isSelected = selected?.date === day.date;
                    const hidden = day.items.length - MAX_CHIPS;
                    const late = day.items.some((t) => isLate(t, day.date, today));
                    return (
                      <button
                        key={day.date}
                        role="gridcell"
                        onClick={() => setSelectedDate(day.date)}
                        aria-selected={isSelected}
                        aria-label={`${longDate(day.date)}, ${day.items.length} ${day.items.length === 1 ? "lançamento" : "lançamentos"}${late ? ", com conta vencida" : ""}`}
                        className={`min-w-0 min-h-[60px] md:min-h-[112px] text-left rounded-[10px] p-1 md:p-2 flex flex-col gap-1 border transition-colors ${
                          isSelected ? "border-[var(--accent)] bg-[var(--glow)]" : "border-[var(--border)] hover:border-[var(--border-strong)]"} ${day.date < today && !isSelected ? "bg-transparent" : "bg-[var(--surface-2)]"}`}
                      >
                        <span className="flex items-center justify-between">
                          <span className={`text-[12.5px] font-medium tabular-nums w-6 h-6 flex items-center justify-center rounded-full ${day.date === today ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-secondary)]"}`}>{day.day}</span>
                          {late && <AlertTriangle size={14} className="text-[var(--danger)]" aria-hidden />}
                        </span>
                        <span className="flex md:hidden flex-wrap gap-1 px-1">
                          {day.items.slice(0, 4).map((t) => <i key={t.id} className="w-1.5 h-1.5 rounded-full" style={{ background: dot(t), opacity: t.is_paid ? 0.4 : 1 }} />)}
                        </span>
                        {day.items.slice(0, MAX_CHIPS).map((t) => (
                          <span key={t.id} className={`hidden md:flex items-center gap-1.5 text-[12px] leading-[18px] min-w-0 ${t.is_paid ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"}`}>
                            <i className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: dot(t), opacity: t.is_paid ? 0.4 : 1 }} aria-hidden />
                            <span className="truncate flex-1">{displayName(t)}</span>
                            <span className="tabular-nums flex-shrink-0 hidden 2xl:inline">{mask(formatBRLCompact(t.amount))}</span>
                          </span>
                        ))}
                        {hidden > 0 && <span className="hidden md:block text-[12px] text-[var(--text-muted)]">mais {hidden}</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
              <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-[12.5px] text-[var(--text-secondary)] mt-3 px-1">
                <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full bg-[var(--accent)]" aria-hidden />Receita</span>
                <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full bg-[var(--danger)]" aria-hidden />Despesa</span>
                <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full bg-[var(--border-strong)]" aria-hidden />Transferência</span>
                <span>Mais claro já foi pago</span>
              </div>
            </div>
          )}
        </Panel>

        <div className="flex flex-col gap-4">
          {selected && (
            <Panel title={longDate(selected.date)} aside={<Button size="sm" variant="secondary" onClick={() => setAdding(true)}><Plus size={14} /> Lançar</Button>}>
              {selected.items.length === 0 ? <p className="text-[13px] text-[var(--text-secondary)]">Nada vence neste dia.</p> : (
                <ul className="divide-y divide-[var(--border)] -my-2">
                  {selected.items.map((t) => {
                    const name = displayName(t);
                    const income = t.transaction_type === "income";
                    const late = isLate(t, selected.date, today);
                    return (
                      <li key={t.id} className="flex items-center gap-2 py-2.5">
                        <div className="flex-1 min-w-0">
                          <div className="text-[13.5px] truncate">{name}</div>
                          <div className="text-[12.5px] text-[var(--text-muted)] truncate">{[t.category_name, t.credit_card_name ?? t.bank_account_name].filter(Boolean).join(", ") || "Sem categoria"}</div>
                        </div>
                        <div className="text-right whitespace-nowrap">
                          <div className={`text-[13.5px] font-medium tabular-nums ${income ? "text-[var(--accent)]" : ""}`}>{income ? "+" : ""}{money(t.amount)}</div>
                          <div className={`text-[12.5px] ${late ? "text-[var(--danger)]" : "text-[var(--text-muted)]"}`}>{t.is_paid ? (income ? "recebido" : "pago") : late ? "vencida" : "pendente"}</div>
                        </div>
                        {!t.is_paid && !t.credit_card_id && (
                          <Button size="sm" variant="secondary" disabled={pay.isPending} onClick={() => pay.mutate(t.id)} aria-label={`Marcar ${name} como ${income ? "recebido" : "pago"}`}>{income ? "Receber" : "Pagar"}</Button>
                        )}
                        <button onClick={() => edit(t)} aria-label={`Editar ${name}`} className="w-8 h-8 -mr-1.5 flex items-center justify-center rounded-[9px] text-[var(--text-muted)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"><Pencil size={14} /></button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          )}

          <Panel title="Próximos vencimentos">
            {upcoming.length === 0 ? <p className="text-[13px] text-[var(--text-secondary)]">Nada em aberto daqui até o fim do mês.</p> : (
              <ul className="-mx-2">
                {upcoming.map(({ day, txn }) => (
                  <li key={txn.id}>
                    <button onClick={() => setSelectedDate(day.date)} className="w-full flex items-center gap-3 px-2 py-2 rounded-[9px] text-left hover:bg-[var(--surface-2)]">
                      <span className="w-14 text-[12.5px] text-[var(--text-secondary)] tabular-nums">{day.date === today ? "hoje" : `${WEEKDAYS[fromISODate(day.date).getDay()]} ${day.day}`}</span>
                      <span className="flex-1 min-w-0 text-[13px] truncate">{displayName(txn)}</span>
                      <span className={`text-[13px] font-medium tabular-nums ${txn.transaction_type === "income" ? "text-[var(--accent)]" : ""}`}>{money(txn.amount)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      {adding && selected && <TransactionModal preset={{ date: selected.date }} onClose={() => setAdding(false)} />}
      {dialogs}
    </div>
  );
}
