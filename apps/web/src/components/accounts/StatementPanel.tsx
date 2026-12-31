"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Archive, ArrowLeftRight, CreditCard as CardIcon, MoreHorizontal, Pencil, Plus, Scale, Trash2, Undo2 } from "lucide-react";
import type { Account, AccountStatement, PendingEntry, StatementEntry } from "@/lib/accounts-api";
import type { FinanceTransaction } from "@/lib/finance-api";
import { useAccountStatement } from "@/hooks/useAccounts";
import { usePayTransaction, useUnpayTransaction } from "@/hooks/useFinance";
import { useMask } from "@/hooks/useMask";
import { useUIStore } from "@/store/useUIStore";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/Menu";
import { Panel } from "@/components/ui/Panel";
import { Skeleton } from "@/components/ui/Skeleton";
import { MonthStepper } from "@/components/finances/MonthStepper";
import { useTransactionDialogs } from "@/components/finances/useTransactionDialogs";
import { addMonths, formatDay, fromISODate, monthLabel, relativeDay, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { displayName } from "@/lib/transactions";

const ICON_BUTTON = "w-9 h-9 flex items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors";
const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Saldo no fim de cada mês. Barras a partir do zero; negativo desce. */
function BalanceHistory({ history, month, onMonth }: { history: AccountStatement["history"]; month: string; onMonth: (m: string) => void }) {
  const mask = useMask();
  const max = Math.max(0, ...history.map((h) => h.balance));
  const min = Math.min(0, ...history.map((h) => h.balance));
  const span = max - min || 1;
  const zero = (max / span) * 100;
  return (
    <div className="flex gap-1" role="group" aria-label="Saldo no fim de cada mês">
      {history.map((h) => {
        const active = h.month === month;
        const height = (Math.abs(h.balance) / span) * 100;
        return (
          <button
            key={h.month}
            onClick={() => onMonth(h.month)}
            aria-pressed={active}
            aria-label={`${monthLabel(h.month)}: ${mask(formatBRL(h.balance))}`}
            className={`flex-1 min-w-0 rounded-[10px] px-1 pt-2 pb-1.5 transition-colors ${active ? "bg-[var(--surface-3)]" : "hover:bg-[var(--surface-2)]"}`}
          >
            <span className="relative block h-16" aria-hidden>
              <span
                className={`absolute left-1/2 -translate-x-1/2 w-6 ${h.balance >= 0 ? "rounded-t-[4px]" : "rounded-b-[4px]"}`}
                style={{
                  top: `${h.balance >= 0 ? zero - height : zero}%`,
                  height: `max(2px, ${height}%)`,
                  background: h.balance < 0 ? "var(--danger)" : active ? "var(--accent)" : "var(--border-strong)",
                }}
              />
            </span>
            <span className={`block mt-1.5 text-[12px] ${active ? "font-semibold" : "text-[var(--text-secondary)]"}`}>{monthLabel(h.month, { short: true })}</span>
            <span className="hidden sm:block text-[11.5px] tabular-nums text-[var(--text-muted)] truncate">{mask(formatBRL(h.balance).replace("R$ ", ""))}</span>
          </button>
        );
      })}
    </div>
  );
}

export function StatementPanel({ account, color, month, onMonth, onEdit, onAdjust, onArchive }: {
  account: Account; color: string; month: string; onMonth: (m: string) => void; onEdit: () => void; onAdjust: () => void; onArchive: () => void;
}) {
  const mask = useMask();
  const { data, isPending, isError, refetch, isPlaceholderData } = useAccountStatement(account.id, month);
  const openComposer = useUIStore((s) => s.openComposer);
  const pay = usePayTransaction();
  const unpay = useUnpayTransaction();
  const { edit, remove, dialogs } = useTransactionDialogs();
  const today = todayISO();

  const days = useMemo(() => {
    const groups: { day: string; entries: StatementEntry[] }[] = [];
    for (const e of data?.entries ?? []) {
      const day = e.moved_at.slice(0, 10);
      if (groups.at(-1)?.day === day) groups.at(-1)!.entries.push(e);
      else groups.push({ day, entries: [e] });
    }
    return groups;
  }, [data]);

  const detail = (t: FinanceTransaction) =>
    t.transaction_type === "transfer" && t.source !== "invoice_payment"
      ? t.bank_account_id === account.id ? `Para ${t.to_bank_account_name ?? "outra conta"}` : `De ${t.bank_account_name ?? "outra conta"}`
      : t.source === "invoice_payment" ? "Pagamento de fatura" : t.source === "balance_adjustment" ? "Ajuste de saldo" : t.category_name ?? "Sem categoria";

  const amount = (effect: number) => (
    <span className={`tabular-nums text-[14px] font-medium whitespace-nowrap ${effect > 0 ? "text-[var(--accent)]" : ""}`}>
      {mask(`${effect > 0 ? "+" : "−"}${formatBRL(Math.abs(effect))}`)}
    </span>
  );

  const rowMenu = (t: StatementEntry | PendingEntry, moved: boolean) => (
    <Menu trigger={<button className={ICON_BUTTON} aria-label={`Opções de ${displayName(t)}`}><MoreHorizontal size={17} /></button>}>
      {t.source !== "invoice_payment" && <MenuItem icon={Pencil} onSelect={() => edit(t)}>Editar</MenuItem>}
      {moved && t.source === "manual" && <MenuItem icon={Undo2} onSelect={() => unpay.mutate(t.id)}>Voltar para pendente</MenuItem>}
      <MenuSeparator />
      <MenuItem icon={Trash2} danger onSelect={() => remove(t)}>Excluir</MenuItem>
    </Menu>
  );

  const upcoming = data && (data.pending.length > 0 || data.invoices.length > 0);

  return (
    <div className={`min-w-0 grid gap-5 items-start ${upcoming ? "2xl:grid-cols-[minmax(0,1fr)_400px]" : ""}`}>
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-[14px] text-[var(--text-secondary)]">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} aria-hidden />
              <span className="truncate">{account.name}</span>
            </h2>
            <p className={`text-[32px] leading-10 font-semibold tabular-nums tracking-[-.03em] ${account.balance < 0 ? "text-[var(--danger)]" : ""}`}>{mask(formatBRL(account.balance))}</p>
            <p className="text-[13px] text-[var(--text-secondary)]">Saldo hoje</p>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => openComposer({ accountId: account.id })}><Plus size={16} /> Lançar</Button>
            <Button variant="secondary" onClick={onAdjust}><Scale size={16} /> Conferir saldo</Button>
            <Menu trigger={<button className={ICON_BUTTON} aria-label="Mais opções da conta"><MoreHorizontal size={18} /></button>}>
              <MenuItem icon={ArrowLeftRight} onSelect={() => openComposer({ type: "transfer", accountId: account.id })}>Transferir</MenuItem>
              <MenuItem icon={Pencil} onSelect={onEdit}>Editar conta</MenuItem>
              <MenuSeparator />
              <MenuItem icon={Archive} danger onSelect={onArchive} hint="O histórico continua salvo">Arquivar conta</MenuItem>
            </Menu>
          </div>
        </div>

        {isError ? (
          <ErrorState title="Não foi possível abrir o extrato." onRetry={refetch} />
        ) : isPending || !data ? (
          <div className="mt-6 flex flex-col gap-3"><Skeleton className="h-24" />{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>
        ) : (
          <div className={`transition-opacity ${isPlaceholderData ? "opacity-50" : ""}`}>
            <div className="mt-5 pt-4 border-t border-[var(--border)]"><BalanceHistory history={data.history} month={month} onMonth={onMonth} /></div>

            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 mt-5">
              <MonthStepper month={month} onShift={(d) => onMonth(addMonths(month, d))} />
              <dl className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
                {([["Entrou", data.income], ["Saiu", data.expense], ["Começou com", data.opening_balance]] as const).map(([label, value]) => (
                  <div key={label} className="flex gap-1.5"><dt className="text-[var(--text-secondary)]">{label}</dt><dd className="tabular-nums font-medium">{mask(formatBRL(value))}</dd></div>
                ))}
              </dl>
            </div>

            {days.length === 0 ? (
              <p className="py-12 text-center text-[13.5px] text-[var(--text-secondary)]">Nada passou por esta conta em {monthLabel(month)}.</p>
            ) : (
              days.map(({ day, entries }) => (
                <section key={day} className="mt-4">
                  <h3 className="flex justify-between gap-3 pb-1.5 border-b border-[var(--border)] text-[12.5px] text-[var(--text-muted)]">
                    <span>{day === today ? "Hoje" : `${formatDay(day)}, ${WEEKDAYS[fromISODate(day).getDay()]}`}</span>
                    <span className="tabular-nums">saldo {mask(formatBRL(entries[0].balance_after))}</span>
                  </h3>
                  <ul>
                    {entries.map((t) => (
                      <li key={t.id} className="flex items-center gap-3 min-h-[52px] py-1">
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: t.category_color ?? "var(--border-strong)" }} aria-hidden />
                        <span className="flex-1 min-w-0">
                          <span className="block text-[14px] truncate">{displayName(t)}</span>
                          <span className="block text-[12.5px] text-[var(--text-muted)] truncate">{detail(t)}</span>
                        </span>
                        {amount(t.effect)}
                        {rowMenu(t, true)}
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>
        )}
      </Panel>

      {data && upcoming && (
        <Panel title={`Ainda em ${monthLabel(month)}`}>
          <ul className="-mt-1 divide-y divide-[var(--border)]">
            {data.invoices.map((inv) => (
              <li key={`${inv.card_id}${inv.month}`} className="flex items-center gap-3 min-h-[56px] py-1.5">
                <CardIcon size={16} className="flex-shrink-0 text-[var(--text-muted)]" aria-hidden />
                <Link href={`/finances/cards?card=${inv.card_id}&month=${inv.month}`} className="flex-1 min-w-0 hover:underline underline-offset-2">
                  <span className="block text-[14px] truncate">Fatura {inv.card_name}</span>
                  <span className="block text-[12.5px] text-[var(--text-muted)]">{inv.due_date < today ? "venceu" : "vence"} {relativeDay(inv.due_date)}</span>
                </Link>
                {amount(-inv.remaining)}
              </li>
            ))}
            {data.pending.map((t) => (
              <li key={t.id} className="flex items-center gap-2 min-h-[56px] py-1.5">
                <span className="flex-1 min-w-0">
                  <span className="block text-[14px] truncate">{displayName(t)}</span>
                  <span className={`block text-[12.5px] ${t.due_date.slice(0, 10) < today ? "text-[var(--danger)]" : "text-[var(--text-muted)]"}`}>
                    {t.due_date.slice(0, 10) < today ? "venceu" : t.effect > 0 ? "entra" : "vence"} {relativeDay(t.due_date)}
                  </span>
                </span>
                {amount(t.effect)}
                <Button size="sm" variant="secondary" disabled={pay.isPending} onClick={() => pay.mutate(t.id)} aria-label={`${t.effect > 0 ? "Marcar como recebido" : "Marcar como pago"}: ${displayName(t)}`}>
                  {t.effect > 0 ? "Recebi" : "Paguei"}
                </Button>
                {rowMenu(t, false)}
              </li>
            ))}
          </ul>
          <p className="flex justify-between gap-3 mt-3 pt-3.5 border-t border-[var(--border)] text-[13.5px]">
            <span className="text-[var(--text-secondary)]">Saldo previsto no fim do mês</span>
            <span className={`tabular-nums font-semibold ${data.projected_balance < 0 ? "text-[var(--danger)]" : ""}`}>{mask(formatBRL(data.projected_balance))}</span>
          </p>
        </Panel>
      )}

      {dialogs}
    </div>
  );
}
