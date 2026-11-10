"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CalendarDays, CheckCircle2, CircleDollarSign, Pencil, Repeat } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useCategories, usePayTransaction } from "@/hooks/useFinance";
import { useAccounts } from "@/hooks/useAccounts";
import { useCards } from "@/hooks/useCards";
import { useMask } from "@/hooks/useMask";
import { buildHolderOptions } from "@/lib/holders";
import { buildCalendar, calendarTotals, type CalendarDay } from "@/lib/finance-calendar";
import { listTransactions, type FinanceTransaction } from "@/lib/finance-api";
import { formatBRLExact, formatBRLCompact } from "@/components/charts/chartTheme";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/ErrorState";
import { MonthStepper, monthKey, monthLabel } from "./MonthStepper";
import { TransactionModal } from "./TransactionModal";

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MAX_CHIPS = 3;

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function monthBounds(month: string): { from: string; to: string } {
  const [year, mon] = month.split("-").map(Number);
  return {
    from: new Date(Date.UTC(year, mon - 1, 1)).toISOString(),
    to: new Date(Date.UTC(year, mon, 0, 23, 59, 59)).toISOString(),
  };
}

function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split("-").map(Number);
  return monthKey(new Date(year, mon - 1 + delta, 1));
}

function toneOf(txn: FinanceTransaction): string {
  if (txn.transaction_type === "income") return "var(--accent)";
  if (txn.transaction_type === "transfer") return "var(--text-muted)";
  return "var(--danger)";
}

function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const label = new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function Stat({ label, value, hint, color, icon: Icon }: { label: string; value: string; hint?: string; color?: string; icon: typeof CalendarDays }) {
  return (
    <div className="flex-1 min-w-[150px] border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card-sm)] px-4 py-3">
      <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
        <Icon size={12} /> {label}
      </div>
      <div className="font-mono text-[17px] mt-1 tabular-nums" style={{ color: color ?? "var(--text-primary)" }}>{value}</div>
      {hint && <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">{hint}</div>}
    </div>
  );
}

/** Calendário de contas: o mês em grade, cada lançamento no dia em que vence.
 *
 * A lista de lançamentos responde "o que aconteceu"; esta tela responde "o
 * que vem aí e em que dia" — a pergunta de quem organiza o caixa do mês
 * (salário cai dia 5, aluguel dia 10, fatura dia 15). Mesma fonte de dados da
 * lista (inclusive as ocorrências projetadas das recorrências), então o que
 * se paga aqui aparece pago lá. */
export function CalendarClient() {
  const mask = useMask();
  const today = todayIso();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [holder, setHolder] = useState("");
  const [editing, setEditing] = useState<FinanceTransaction | undefined>(undefined);

  const { data: accounts = [] } = useAccounts();
  const { data: cards = [] } = useCards();
  const holderOptions = useMemo(() => buildHolderOptions(accounts, cards), [accounts, cards]);
  const { data: categories = [] } = useCategories();
  const bounds = useMemo(() => monthBounds(month), [month]);
  // A API devolve no máximo 200 por página; um mês cheio (fatura de cartão
  // confirmada + recorrências) passa disso, então busca todas as páginas — um
  // calendário com dias faltando seria pior que um calendário lento.
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["finance", "transactions", "calendar", month, holder],
    queryFn: async () => {
      const filters = { date_from: bounds.from, date_to: bounds.to, per_page: 200, holder: holder || undefined };
      const first = await listTransactions({ ...filters, page: 1 });
      const items = [...first.items];
      for (let page = 2; items.length < first.total && page <= 10; page++) {
        const next = await listTransactions({ ...filters, page });
        if (next.items.length === 0) break;
        items.push(...next.items);
      }
      return { items };
    },
    staleTime: 30_000,
  });
  const payMutation = usePayTransaction();

  const weeks = useMemo(() => buildCalendar(month, data?.items ?? []), [month, data]);
  const totals = useMemo(() => calendarTotals(weeks, today), [weeks, today]);
  const days = weeks.flat();
  const selected: CalendarDay | undefined =
    days.find((d) => d.date === selectedDate && d.inMonth) ?? days.find((d) => d.inMonth && d.items.length > 0) ?? days.find((d) => d.inMonth);

  const upcoming = days
    .filter((d) => d.inMonth && d.date >= today)
    .flatMap((d) => d.items.filter((t) => !t.is_paid && t.transaction_type !== "transfer").map((t) => ({ day: d, txn: t })))
    .slice(0, 6);

  const changeMonth = (delta: number) => {
    const next = shiftMonth(month, delta);
    setMonth(next);
    // Ao trocar de mês, a seleção vai para hoje (se for o mês corrente) ou dia 1.
    setSelectedDate(next === today.slice(0, 7) ? today : `${next}-01`);
  };

  return (
    <div className="p-[26px_30px_60px] flex flex-col gap-[18px]">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="text-sm font-semibold text-[var(--text-primary)]">Calendário</div>
        <MonthStepper month={month} onShift={changeMonth} />
        {month !== today.slice(0, 7) && (
          <button
            onClick={() => { setMonth(today.slice(0, 7)); setSelectedDate(today); }}
            className="px-2.5 py-1 text-xs rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Hoje
          </button>
        )}
        {holderOptions.length > 1 && (
          <select
            value={holder}
            onChange={(e) => setHolder(e.target.value)}
            aria-label="Filtrar por titular"
            className="px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--surface-2)] text-[var(--text-secondary)]"
          >
            {holderOptions.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
          </select>
        )}
      </div>

      <div className="flex gap-3 flex-wrap">
        <Stat icon={ArrowDownLeft} label="A receber" value={mask(formatBRLExact(totals.toReceive))} hint={`já recebido ${mask(formatBRLExact(totals.received))}`} color="var(--accent)" />
        <Stat icon={ArrowUpRight} label="A pagar" value={mask(formatBRLExact(totals.toPay))} hint={`já pago ${mask(formatBRLExact(totals.paid))}`} color="var(--danger)" />
        <Stat
          icon={CalendarDays}
          label="Saldo previsto do mês"
          value={mask(formatBRLExact(totals.toReceive + totals.received - totals.toPay - totals.paid))}
          hint="entradas − saídas, pagas ou não"
        />
        <Stat
          icon={AlertTriangle}
          label="Em atraso"
          value={totals.overdueCount > 0 ? mask(formatBRLExact(totals.overdue)) : "Nada"}
          hint={totals.overdueCount > 0 ? `${totals.overdueCount} conta${totals.overdueCount > 1 ? "s" : ""} vencida${totals.overdueCount > 1 ? "s" : ""} sem pagar` : "nenhuma conta vencida"}
          color={totals.overdueCount > 0 ? "var(--warning)" : undefined}
        />
      </div>

      <div className="grid gap-[18px] xl:grid-cols-[minmax(0,1fr)_360px] items-start">
        <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-3 sm:p-4 shadow-[var(--shadow)] animate-rise-up overflow-x-auto">
          {isError ? (
            <ErrorState title="Não foi possível carregar o calendário." onRetry={refetch} />
          ) : (
            <div className="min-w-[640px]" role="grid" aria-label={`Calendário de ${monthLabel(month)}`}>
              <div className="grid grid-cols-7 gap-1.5 mb-1.5" role="row">
                {WEEKDAYS.map((w) => (
                  <div key={w} role="columnheader" className="px-2 text-[10.5px] uppercase tracking-[.06em] text-[var(--text-muted)]">{w}</div>
                ))}
              </div>
              {isLoading ? (
                <Skeleton className="h-[520px]" />
              ) : (
                weeks.map((week) => (
                  <div key={week[0].date} className="grid grid-cols-7 gap-1.5 mb-1.5" role="row">
                    {week.map((day) => {
                      const isToday = day.date === today;
                      const isSelected = selected?.date === day.date;
                      const hidden = day.items.length - MAX_CHIPS;
                      return (
                        <button
                          key={day.date}
                          role="gridcell"
                          disabled={!day.inMonth}
                          onClick={() => setSelectedDate(day.date)}
                          aria-selected={isSelected}
                          aria-label={`${longDate(day.date)}, ${day.items.length} lançamento${day.items.length === 1 ? "" : "s"}`}
                          className="min-h-[104px] text-left rounded-xl p-2 flex flex-col gap-1 transition-colors disabled:cursor-default"
                          style={{
                            border: `1px solid ${isSelected ? "var(--accent)" : "var(--border)"}`,
                            background: isSelected ? "var(--glow)" : day.inMonth ? "var(--surface-2)" : "transparent",
                            opacity: day.inMonth ? 1 : 0.35,
                          }}
                        >
                          <span className="flex items-center justify-between">
                            <span
                              className="text-[12px] font-semibold tabular-nums w-[22px] h-[22px] flex items-center justify-center rounded-full"
                              style={isToday ? { background: "var(--accent)", color: "var(--on-accent)" } : { color: "var(--text-secondary)" }}
                            >
                              {day.day}
                            </span>
                            {day.inMonth && day.date < today && day.pendingExpense > 0 && (
                              <AlertTriangle size={12} className="text-[var(--warning)]" aria-label="Conta vencida sem pagar" />
                            )}
                          </span>
                          {day.inMonth && day.items.slice(0, MAX_CHIPS).map((t) => (
                            <span
                              key={t.id}
                              className="flex items-center gap-1 text-[10.5px] leading-tight rounded-md px-1.5 py-[3px] min-w-0"
                              style={{ background: "var(--surface-3)", opacity: t.is_paid ? 0.55 : 1 }}
                            >
                              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: toneOf(t) }} />
                              <span className="truncate flex-1 text-[var(--text-secondary)]">{t.description ?? t.category_name ?? "Lançamento"}</span>
                              <span className="tabular-nums flex-shrink-0 text-[var(--text-primary)]">{mask(formatBRLCompact(Number(t.amount)))}</span>
                            </span>
                          ))}
                          {day.inMonth && hidden > 0 && (
                            <span className="text-[10px] text-[var(--text-muted)] px-1.5">+{hidden} mais</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
              <div className="flex items-center gap-4 flex-wrap text-[10.5px] text-[var(--text-muted)] mt-2 px-1">
                <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full" style={{ background: "var(--accent)" }} />Receita</span>
                <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full" style={{ background: "var(--danger)" }} />Despesa</span>
                <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full" style={{ background: "var(--text-muted)" }} />Transferência</span>
                <span>Apagado = já pago</span>
                <span className="flex items-center gap-1"><AlertTriangle size={11} className="text-[var(--warning)]" /> vencida sem pagar</span>
              </div>
            </div>
          )}
        </section>

        <div className="flex flex-col gap-[18px]">
          <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5 shadow-[var(--shadow)] animate-rise-up">
            <div className="text-sm font-semibold text-[var(--text-primary)]">{selected ? longDate(selected.date) : "—"}</div>
            {selected && (selected.income > 0 || selected.expense > 0) && (
              <div className="flex gap-4 text-[11.5px] mt-1">
                {selected.income > 0 && <span style={{ color: "var(--accent)" }}>+ {mask(formatBRLExact(selected.income))}</span>}
                {selected.expense > 0 && <span style={{ color: "var(--danger)" }}>− {mask(formatBRLExact(selected.expense))}</span>}
              </div>
            )}
            <div className="mt-3">
              {!selected || selected.items.length === 0 ? (
                <p className="text-[12.5px] text-[var(--text-muted)] py-4">Nenhum lançamento vence neste dia.</p>
              ) : (
                selected.items.map((t) => (
                  <div key={t.id} className="flex items-center gap-2.5 py-2.5 border-b border-[var(--border)] last:border-b-0">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: toneOf(t) }} />
                    <div className="flex-1 min-w-0">
                      <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate flex items-center gap-1.5">
                        {t.description ?? t.category_name ?? "Lançamento"}
                        {t.is_recurring && <Repeat size={11} className="text-[var(--text-muted)] flex-shrink-0" />}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                        {[t.category_name, t.bank_account_name].filter(Boolean).join(" · ") || "Sem categoria"}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="text-[12.5px] font-semibold tabular-nums" style={{ color: toneOf(t) }}>{mask(formatBRLExact(Number(t.amount)))}</div>
                      {t.is_paid ? (
                        <div className="text-[10.5px] flex items-center justify-end gap-1" style={{ color: "var(--accent)" }}><CheckCircle2 size={10} /> pago</div>
                      ) : (
                        <div className="text-[10.5px]" style={{ color: selected.date < today && t.transaction_type === "expense" ? "var(--warning)" : "var(--text-muted)" }}>
                          {selected.date < today && t.transaction_type === "expense" ? "vencida" : "pendente"}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center flex-shrink-0">
                      {!t.is_paid && (
                        <button
                          onClick={() => payMutation.mutate(t.id)}
                          disabled={payMutation.isPending}
                          className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-medium rounded-md disabled:opacity-50"
                          style={{ color: "var(--accent)", background: "var(--glow)" }}
                          aria-label={`Marcar ${t.description ?? "lançamento"} como ${t.transaction_type === "income" ? "recebido" : "pago"}`}
                        >
                          <CircleDollarSign size={12} /> {t.transaction_type === "income" ? "Receber" : "Pagar"}
                        </button>
                      )}
                      <button
                        onClick={() => setEditing(t)}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        aria-label={`Editar ${t.description ?? "lançamento"}`}
                      >
                        <Pencil size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5 shadow-[var(--shadow)] animate-rise-up" style={{ animationDelay: ".06s" }}>
            <div className="text-sm font-semibold text-[var(--text-primary)] mb-2">Próximos vencimentos</div>
            {upcoming.length === 0 ? (
              <p className="text-[12.5px] text-[var(--text-muted)]">Nada pendente daqui até o fim do mês.</p>
            ) : (
              upcoming.map(({ day, txn }) => (
                <button
                  key={txn.id}
                  onClick={() => setSelectedDate(day.date)}
                  className="w-full flex items-center gap-3 py-2 text-left border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--surface-2)] rounded-md px-1"
                >
                  <span className="w-9 text-center flex-shrink-0">
                    <span className="block text-[14px] font-semibold tabular-nums text-[var(--text-primary)] leading-none">{day.day}</span>
                    <span className="block text-[9.5px] uppercase text-[var(--text-muted)] mt-0.5">{day.date === today ? "hoje" : WEEKDAYS[new Date(`${day.date}T12:00:00`).getDay()]}</span>
                  </span>
                  <span className="flex-1 min-w-0 text-[12.5px] text-[var(--text-secondary)] truncate">{txn.description ?? txn.category_name ?? "Lançamento"}</span>
                  <span className="text-[12.5px] font-semibold tabular-nums" style={{ color: toneOf(txn) }}>{mask(formatBRLExact(Number(txn.amount)))}</span>
                </button>
              ))
            )}
          </section>
        </div>
      </div>

      {editing && <TransactionModal categories={categories} editing={editing} onClose={() => setEditing(undefined)} />}
    </div>
  );
}
