"use client";

import { useState } from "react";
import { Check, CircleAlert, Link2, Trash2 } from "lucide-react";
import { useConfirmInvoice, useDeleteInvoice, useInvoiceAnalytics, useInvoiceDetail, useUpdateInvoiceItem } from "@/hooks/useCards";
import { useCategories } from "@/hooks/useFinance";
import { useMask } from "@/hooks/useMask";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDay, monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

/** Conferência do que foi lido no arquivo. Compra que já estava lançada à mão
 *  aparece vinculada, para não entrar duas vezes. */
export function ReviewInvoiceModal({ invoiceId, onClose }: { invoiceId: string; onClose: () => void }) {
  const mask = useMask();
  const { data: invoice, isError } = useInvoiceDetail(invoiceId);
  const { data: analytics } = useInvoiceAnalytics(invoiceId);
  const { data: categories = [] } = useCategories();
  const updateItem = useUpdateInvoiceItem(invoiceId);
  const confirm = useConfirmInvoice();
  const discard = useDeleteInvoice();
  const [askDiscard, setAskDiscard] = useState(false);

  const items = invoice?.items ?? [];
  const active = items.filter((i) => !i.is_ignored);
  const total = active.reduce((sum, i) => sum + i.amount, 0);
  const matched = active.filter((i) => i.financial_transaction_id).length;
  const editable = invoice?.status === "review";
  const options = [
    { value: "", label: "Sem categoria" },
    ...categories.filter((c) => c.category_type === "expense" && c.is_active).map((c) => ({ value: c.id, label: c.name, color: c.color })),
  ];
  const grid = "md:grid md:grid-cols-[28px_minmax(0,1fr)_190px_110px] md:items-center md:gap-3";

  return (
    <Modal
      title={invoice ? `Conferir fatura de ${monthLabel(invoice.reference_month.slice(0, 7))}` : "Conferir fatura"}
      description="Desmarque o que não deve entrar e ajuste as categorias."
      onClose={onClose}
      maxWidth="2xl"
      footer={
        editable && (
          askDiscard ? (
            <>
              <span className="mr-auto self-center text-[13px] text-[var(--text-secondary)]">Descartar esta importação? Nada foi lançado ainda.</span>
              <Button variant="ghost" onClick={() => setAskDiscard(false)}>Voltar</Button>
              <Button variant="danger" loading={discard.isPending} onClick={() => discard.mutate(invoiceId, { onSuccess: onClose })}>Descartar</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" className="mr-auto -ml-3" onClick={() => setAskDiscard(true)}><Trash2 size={15} /> Descartar</Button>
              <Button loading={confirm.isPending} disabled={active.length === 0} onClick={() => confirm.mutate(invoiceId, { onSuccess: onClose })}>
                Lançar {active.length} {active.length === 1 ? "compra" : "compras"}
              </Button>
            </>
          )
        )
      }
    >
      {isError ? (
        <p className="py-8 text-center text-[13.5px] text-[var(--text-secondary)]">Esta importação não existe mais.</p>
      ) : !invoice ? (
        <div className="flex flex-col gap-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>
      ) : (
        <>
          <p className="text-[13.5px] text-[var(--text-secondary)] mb-3">
            <span className="tabular-nums font-semibold text-[var(--text-primary)]">{mask(formatBRL(total))}</span> em {active.length} {active.length === 1 ? "compra" : "compras"}
            {matched > 0 && `, ${matched} já ${matched === 1 ? "estava lançada" : "estavam lançadas"} e não ${matched === 1 ? "será duplicada" : "serão duplicadas"}`}.
          </p>
          {(analytics?.findings ?? []).map((f, i) => (
            <div key={i} className="flex items-start gap-2.5 mb-2 px-3 py-2.5 rounded-[10px] bg-[var(--surface-2)] border border-[var(--border)] text-[13px]">
              <CircleAlert size={16} className="mt-0.5 flex-shrink-0 text-[var(--warning)]" aria-hidden />
              <span><span className="font-medium">{f.title}.</span> <span className="text-[var(--text-secondary)]">{f.description}</span></span>
            </div>
          ))}
          <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {items.map((item) => (
              <li key={item.id} className={`${grid} py-2.5 ${item.is_ignored ? "text-[var(--text-muted)]" : ""}`}>
                <label className="hidden md:flex w-7 h-7 items-center justify-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-[17px] h-[17px]"
                    checked={!item.is_ignored}
                    disabled={!editable}
                    onChange={(e) => updateItem.mutate({ itemId: item.id, input: { is_ignored: !e.target.checked } })}
                    aria-label={`Lançar ${item.description}`}
                  />
                </label>
                <div className="min-w-0 flex items-center gap-3 md:block">
                  <input
                    type="checkbox"
                    className="md:hidden w-5 h-5 flex-shrink-0"
                    checked={!item.is_ignored}
                    disabled={!editable}
                    onChange={(e) => updateItem.mutate({ itemId: item.id, input: { is_ignored: !e.target.checked } })}
                    aria-label={`Incluir ${item.description}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[13.5px] truncate ${item.is_ignored ? "line-through" : ""}`} title={item.description}>{item.description}</span>
                    <span className="flex flex-wrap items-center gap-x-2 text-[12px] text-[var(--text-muted)]">
                      {item.purchase_date && formatDay(item.purchase_date)}
                      {item.installment_total && item.installment_total > 1 && <span>parcela {item.installment_no} de {item.installment_total}</span>}
                      {editable && item.financial_transaction_id && (
                        <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                          <Link2 size={12} aria-hidden /> já lançada
                          <button type="button" className="ml-1 underline underline-offset-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]" onClick={() => updateItem.mutate({ itemId: item.id, input: { matched: false } })}>
                            não é a mesma
                          </button>
                        </span>
                      )}
                      {!editable && item.financial_transaction_id && <span className="inline-flex items-center gap-1"><Check size={12} aria-hidden /> lançada</span>}
                    </span>
                  </span>
                  <span className="md:hidden tabular-nums text-[13.5px] font-medium">{mask(formatBRL(item.amount))}</span>
                </div>
                <div className="mt-2 md:mt-0">
                  <Select
                    size="sm"
                    ariaLabel={`Categoria de ${item.description}`}
                    disabled={!editable || item.is_ignored}
                    value={item.category_id ?? ""}
                    onChange={(v) => updateItem.mutate({ itemId: item.id, input: { category_id: v || undefined } })}
                    options={options}
                  />
                </div>
                <span className="hidden md:block text-right tabular-nums text-[13.5px] font-medium">{mask(formatBRL(item.amount))}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
