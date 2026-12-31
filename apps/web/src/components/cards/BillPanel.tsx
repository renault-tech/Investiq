"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CreditCard as CardIcon, FileUp, MoreHorizontal, Pencil, Plus, Repeat, Settings2, Trash2, Undo2 } from "lucide-react";
import { Bill, CardOverview, CreditCard } from "@/lib/cards-api";
import type { FinanceTransaction } from "@/lib/finance-api";
import { useBill, useUndoBillPayment } from "@/hooks/useCards";
import { useUpdateTransaction } from "@/hooks/useFinance";
import { useMask } from "@/hooks/useMask";
import { useUIStore } from "@/store/useUIStore";
import { BILL_STATUS } from "@/lib/card-look";
import { Button } from "@/components/ui/Button";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/Menu";
import { Panel } from "@/components/ui/Panel";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/ErrorState";
import { useTransactionDialogs } from "@/components/finances/useTransactionDialogs";
import { addMonths, formatDay, monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { displayName } from "@/lib/transactions";

const ICON_BUTTON = "w-9 h-9 flex items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors";

/** Meses em barras: escolher a fatura e ver a evolução é o mesmo gesto. */
function MonthStrip({ bills, month, onSelect }: { bills: Bill[]; month: string; onSelect: (month: string) => void }) {
  const mask = useMask();
  const ref = useRef<HTMLDivElement>(null);
  const max = Math.max(1, ...bills.map((b) => b.total));

  useEffect(() => {
    const strip = ref.current;
    const current = strip?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (strip && current) strip.scrollLeft = current.offsetLeft - strip.clientWidth / 2 + current.clientWidth / 2;
  }, [month, bills.length]);

  return (
    <div ref={ref} role="group" aria-label="Escolher a fatura" className="relative flex gap-1 overflow-x-auto -mx-5 px-5 pb-1 [scrollbar-width:thin]">
      {bills.map((b) => {
        const active = b.month === month;
        return (
          <button
            key={b.month}
            onClick={() => onSelect(b.month)}
            aria-pressed={active}
            aria-label={`Fatura de ${monthLabel(b.month)}, ${mask(formatBRL(b.total))}, ${BILL_STATUS[b.status].label.toLowerCase()}`}
            className={`group flex-1 min-w-[86px] max-w-[132px] rounded-[12px] px-2 pt-2 pb-2 transition-colors ${active ? "bg-[var(--surface-3)]" : "hover:bg-[var(--surface-2)]"}`}
          >
            <span className="flex items-end justify-center h-[52px]" aria-hidden>
              <span
                className="w-7 rounded-t-[4px] transition-[height] duration-300"
                style={{
                  height: b.total > 0 ? `${Math.max(6, (b.total / max) * 100)}%` : 2,
                  background: active ? "var(--accent)" : b.status === "overdue" ? "var(--danger)" : "var(--border-strong)",
                }}
              />
            </span>
            <span className={`block mt-2 text-[12.5px] text-center ${active ? "font-semibold" : "text-[var(--text-secondary)]"}`}>{monthLabel(b.month, { short: true })}</span>
            <span className="block text-[12px] text-center tabular-nums text-[var(--text-muted)]">{b.total > 0 ? mask(formatBRL(b.total).replace("R$ ", "")) : "vazia"}</span>
          </button>
        );
      })}
    </div>
  );
}

interface BillPanelProps {
  card: CreditCard;
  overview: CardOverview;
  month: string;
  onMonth: (month: string) => void;
  onPay: (bill: Bill) => void;
  onImport: () => void;
  onReview: (invoiceId: string) => void;
  onEditCard: () => void;
  onDeleteCard: () => void;
}

export function BillPanel({ card, overview, month, onMonth, onPay, onImport, onReview, onEditCard, onDeleteCard }: BillPanelProps) {
  const mask = useMask();
  const { data: bill, isPending, isError, refetch, isPlaceholderData } = useBill(card.id, month);
  const openComposer = useUIStore((s) => s.openComposer);
  const update = useUpdateTransaction();
  const { edit, remove, dialogs } = useTransactionDialogs();
  const undo = useUndoBillPayment();
  const [order, setOrder] = useState<"date" | "amount">("date");

  const bills = useMemo(() => {
    const byMonth = new Map<string, Bill>();
    for (const b of [...overview.invoices, ...overview.upcoming]) byMonth.set(b.month, b);
    return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
  }, [overview]);

  const entries = useMemo(
    () => (order === "date" ? bill?.entries ?? [] : [...(bill?.entries ?? [])].sort((a, b) => b.amount - a.amount)),
    [bill, order]
  );
  const status = bill && BILL_STATUS[bill.status];
  const draft = bill?.drafts.find((d) => d.status === "review");

  const move = (txn: FinanceTransaction, to: string) =>
    update.mutate({ id: txn.id, input: { invoice_month: to }, scope: "one" });

  return (
    <Panel className="flex flex-col">
      <MonthStrip bills={bills} month={month} onSelect={onMonth} />

      {isError ? (
        <ErrorState title="Não foi possível abrir esta fatura." onRetry={refetch} />
      ) : isPending || !bill || !status ? (
        <div className="mt-6 flex flex-col gap-3"><Skeleton className="h-16" />{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>
      ) : (
        <div className={`transition-opacity ${isPlaceholderData ? "opacity-50" : ""}`}>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 mt-5 pt-5 border-t border-[var(--border)]">
            <div>
              <h2 className="text-[14px] text-[var(--text-secondary)]">
                Fatura de {monthLabel(bill.month)}
                <span className="ml-2 font-medium" style={{ color: status.color }}>{status.label}</span>
              </h2>
              <p className="mt-0.5 text-[32px] leading-10 font-semibold tabular-nums tracking-[-.03em]">{mask(formatBRL(bill.total))}</p>
              <p className="text-[13px] text-[var(--text-secondary)]">
                {bill.status === "future" || bill.status === "open" ? "Fecha" : "Fechou"} em {formatDay(bill.closing_date)}, vence em {formatDay(bill.due_date)}
                {bill.paid > 0 && bill.remaining > 0 && <>. Faltam <span className="tabular-nums font-medium text-[var(--text-primary)]">{mask(formatBRL(bill.remaining))}</span></>}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {bill.remaining > 0 && bill.status !== "future" && (
                <Button onClick={() => onPay(bill)}>{bill.status === "open" ? "Adiantar pagamento" : "Pagar fatura"}</Button>
              )}
              <Button variant="secondary" onClick={() => openComposer({ type: "expense", cardId: card.id })}><Plus size={16} /> Compra</Button>
              <Menu trigger={<button className={ICON_BUTTON} aria-label="Mais opções do cartão"><MoreHorizontal size={18} /></button>}>
                <MenuItem icon={FileUp} onSelect={onImport} hint="PDF ou CSV do banco">Importar fatura</MenuItem>
                <MenuItem icon={Settings2} onSelect={onEditCard}>Editar cartão</MenuItem>
                <MenuSeparator />
                <MenuItem icon={Trash2} danger onSelect={onDeleteCard}>Remover cartão</MenuItem>
              </Menu>
            </div>
          </div>

          {draft && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-[12px] bg-[var(--glow)] text-[13.5px]">
              <span>A fatura de {monthLabel(draft.reference_month.slice(0, 7))} foi lida e espera a sua conferência.</span>
              <Button size="sm" onClick={() => onReview(draft.id)}>Conferir</Button>
            </div>
          )}

          {(entries.length > 0 || bill.payments.length > 0) ? (
            <>
              <div className="flex items-center justify-between mt-6 mb-1">
                <h3 className="text-[13px] text-[var(--text-secondary)]">{bill.count} {bill.count === 1 ? "lançamento" : "lançamentos"}</h3>
                <Segmented ariaLabel="Ordenar por" value={order} onChange={setOrder} options={[{ value: "date", label: "Data" }, { value: "amount", label: "Valor" }]} />
              </div>
              <ul className="divide-y divide-[var(--border)]">
                {bill.payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 min-h-[52px] py-1.5">
                    <span className="w-14 flex-shrink-0 text-[12.5px] tabular-nums text-[var(--text-muted)]">{formatDay(p.paid_at ?? p.due_date)}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px]">Pagamento</span>
                      <span className="block text-[12.5px] text-[var(--text-muted)] truncate">{p.bank_account_name ?? "Feito fora do app"}</span>
                    </span>
                    <span className="tabular-nums text-[14px] font-medium text-[var(--accent)]">{mask(`−${formatBRL(p.amount)}`)}</span>
                    <button className={ICON_BUTTON} aria-label="Desfazer pagamento" title="Desfazer pagamento" disabled={undo.isPending} onClick={() => undo.mutate(p.id)}><Undo2 size={16} /></button>
                  </li>
                ))}
                {entries.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 min-h-[52px] py-1.5">
                    <span className="w-14 flex-shrink-0 text-[12.5px] tabular-nums text-[var(--text-muted)]">{formatDay(t.transaction_date)}</span>
                    <button onClick={() => edit(t)} className="flex-1 min-w-0 text-left rounded-[6px]" title="Editar">
                      <span className="flex items-center gap-1.5">
                        <span className="text-[14px] truncate">{displayName(t)}</span>
                        {t.is_recurring_occurrence && <Repeat size={13} className="flex-shrink-0 text-[var(--text-muted)]" aria-label="Recorrente" />}
                      </span>
                      <span className="flex items-center gap-1.5 text-[12.5px] text-[var(--text-muted)]">
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: t.category_color ?? "var(--border-strong)" }} aria-hidden />
                        <span className="truncate">{t.category_name ?? "Sem categoria"}</span>
                        {(t.installment_total ?? 0) > 1 && <span className="whitespace-nowrap">· {t.installment_no} de {t.installment_total}</span>}
                      </span>
                    </button>
                    <span className={`tabular-nums text-[14px] font-medium ${t.transaction_type === "income" ? "text-[var(--accent)]" : ""}`}>
                      {mask(`${t.transaction_type === "income" ? "−" : ""}${formatBRL(t.amount)}`)}
                    </span>
                    <Menu trigger={<button className={ICON_BUTTON} aria-label={`Opções de ${displayName(t)}`}><MoreHorizontal size={17} /></button>}>
                      <MenuItem icon={Pencil} onSelect={() => edit(t)}>Editar</MenuItem>
                      <MenuItem icon={ArrowLeft} onSelect={() => move(t, addMonths(month, -1))}>Mover para {monthLabel(addMonths(month, -1))}</MenuItem>
                      <MenuItem icon={ArrowRight} onSelect={() => move(t, addMonths(month, 1))}>Mover para {monthLabel(addMonths(month, 1))}</MenuItem>
                      <MenuSeparator />
                      <MenuItem icon={Trash2} danger onSelect={() => remove(t)}>Excluir</MenuItem>
                    </Menu>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="py-12 flex flex-col items-center text-center gap-1">
              <CardIcon size={22} className="text-[var(--text-muted)] mb-1" aria-hidden />
              <p className="text-[14px] font-medium">Nenhuma compra nesta fatura</p>
              <p className="text-[13px] text-[var(--text-muted)] max-w-[46ch]">Lance as compras conforme acontecem ou importe o PDF que o banco manda. Os dois podem conviver: o que já estiver lançado não duplica.</p>
              <div className="flex gap-2 mt-4">
                <Button variant="secondary" onClick={onImport}><FileUp size={16} /> Importar fatura</Button>
              </div>
            </div>
          )}
        </div>
      )}

      {dialogs}
    </Panel>
  );
}
