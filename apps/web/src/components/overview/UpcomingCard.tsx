"use client";

import { useMemo } from "react";
import Link from "next/link";
import { CalendarCheck, CreditCard } from "lucide-react";
import { useCards, useCardsOverview } from "@/hooks/useCards";
import { usePayTransaction, useTransactions } from "@/hooks/useFinance";
import { useMask } from "@/hooks/useMask";
import { addDays, relativeDay, todayISO } from "@/lib/dates";
import type { FinanceTransaction } from "@/lib/finance-api";
import { matchesHolder } from "@/lib/holders";
import { formatBRL } from "@/lib/money";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";

const LIMIT = 6;

interface Row { id: string; date: string; label: string; amount: number; income: boolean; href?: string; transaction?: FinanceTransaction }

/** O que vence nos próximos 15 dias e o que já passou da data, com as faturas
 *  no meio das contas. Dá para pagar daqui mesmo. */
export function UpcomingCard({ holder }: { holder: string }) {
  const mask = useMask();
  const pay = usePayTransaction();
  const today = todayISO();
  const { data, isLoading } = useTransactions({ paid: false, order: "asc", date_from: addDays(today, -60), date_to: addDays(today, 15), holder: holder || undefined, per_page: 200 });
  const { data: cards = [] } = useCards();
  const { data: overview = [] } = useCardsOverview();

  const rows = useMemo<Row[]>(() => {
    const bills = (data?.items ?? [])
      .filter((t) => !t.credit_card_id && t.transaction_type !== "transfer")
      .map((t) => ({ id: t.id, date: t.due_date.slice(0, 10), label: t.description || t.category_name || "Sem descrição", amount: t.amount, income: t.transaction_type === "income", transaction: t }));
    const invoices = cards.filter((c) => c.is_active && matchesHolder(c.holder, holder)).flatMap((c) => {
      const due = overview.find((o) => o.card_id === c.id)?.due_invoice;
      return due && due.remaining > 0 && due.due_date.slice(0, 10) <= addDays(today, 15)
        ? [{ id: `bill-${c.id}`, date: due.due_date.slice(0, 10), label: `Fatura ${c.name}`, amount: due.remaining, income: false, href: `/finances/cards?card=${c.id}&month=${due.month}` }]
        : [];
    });
    return [...bills, ...invoices].sort((a, b) => a.date.localeCompare(b.date));
  }, [data, cards, overview, holder, today]);

  const toPay = rows.filter((r) => !r.income).reduce((s, r) => s + r.amount, 0);

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[14px] font-semibold">Próximas contas</h2>
        {toPay > 0 && <span className="text-[12.5px] text-[var(--text-secondary)] tabular-nums">{mask(formatBRL(toPay))} a pagar</span>}
      </div>
      {isLoading ? <Skeleton className="h-56 mt-4" /> : rows.length === 0 ? (
        <div className="flex-1 flex items-center justify-center"><EmptyState size="sm" icon={CalendarCheck} title="Nada vence nos próximos 15 dias" /></div>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--border)]">
          {rows.slice(0, LIMIT).map((r) => {
            const late = r.date < today;
            return (
              <li key={r.id} className="flex items-center gap-3 py-2.5">
                <span className="flex-1 min-w-0">
                  <span className="block text-[13.5px] font-medium truncate">{r.href && <CreditCard size={14} aria-hidden className="inline -mt-0.5 mr-1.5 text-[var(--text-muted)]" />}{r.label}</span>
                  <span className={`block text-[12.5px] ${late ? "text-[var(--danger)]" : "text-[var(--text-muted)]"}`}>{late ? "venceu " : "vence "}{relativeDay(r.date)}</span>
                </span>
                <span className={`text-[13.5px] font-medium tabular-nums ${r.income ? "text-[var(--accent)]" : ""}`}>{r.income ? "+" : ""}{mask(formatBRL(r.amount))}</span>
                {r.transaction ? (
                  <Button size="sm" variant="secondary" aria-label={`Marcar como ${r.income ? "recebido" : "pago"}: ${r.label}`} onClick={() => pay.mutate(r.transaction!.id)}>{r.income ? "Recebi" : "Paguei"}</Button>
                ) : (
                  <Link href={r.href!} className="inline-flex items-center h-8 px-3 rounded-[9px] border border-[var(--border)] bg-[var(--control)] text-[12.5px] font-medium hover:bg-[var(--surface-3)]">Pagar</Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > LIMIT && <Link href="/finances/calendario" className="mt-auto pt-2 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Mais {rows.length - LIMIT} no calendário</Link>}
    </div>
  );
}
