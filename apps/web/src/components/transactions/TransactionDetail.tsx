"use client";

import { Pencil, RotateCcw, Trash2, X } from "lucide-react";
import type { FinanceTransaction } from "@/lib/finance-api";
import { useAnalytics } from "@/hooks/useAnalytics";
import { usePayTransaction, useUnpayTransaction } from "@/hooks/useFinance";
import { useMask } from "@/hooks/useMask";
import { hasCheckableStatus } from "@/components/finances/TransactionsTable";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { formatBR, monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { SOURCE_LABELS, displayName } from "@/lib/transactions";

export function TransactionDetail({ txn, onClose, onEdit, onRemove }: {
  txn: FinanceTransaction; onClose: () => void; onEdit: () => void; onRemove: () => void;
}) {
  const mask = useMask();
  const pay = usePayTransaction();
  const unpay = useUnpayTransaction();
  const { data: analytics } = useAnalytics(6);
  const history = analytics?.category_matrix.find((row) => row.category_id && row.category_id === txn.category_id);
  const values = history?.values.map(Number) ?? [];
  const max = Math.max(1, ...values);
  const income = txn.transaction_type === "income";
  const transfer = txn.transaction_type === "transfer";
  const checkable = hasCheckableStatus(txn);
  const locked = txn.source === "invoice_payment" || txn.source === "balance_adjustment";

  const rows: [string, string | null | undefined][] = [
    [txn.credit_card_id ? "Compra" : "Data", formatBR(txn.transaction_date)],
    ["Vencimento", txn.due_date.slice(0, 10) !== txn.transaction_date.slice(0, 10) && !txn.credit_card_id ? formatBR(txn.due_date) : null],
    ["Fatura", txn.credit_card_id && txn.invoice_month ? monthLabel(txn.invoice_month.slice(0, 7)) : null],
    [income ? "Recebido em" : "Pago em", txn.is_paid && txn.paid_at && checkable ? formatBR(txn.paid_at) : null],
    ["Categoria", transfer ? null : txn.category_name ?? "Sem categoria"],
    ["Cartão", transfer ? null : txn.credit_card_name],
    [transfer ? "De" : "Conta", txn.bank_account_name],
    ["Para", transfer ? txn.to_bank_account_name ?? txn.credit_card_name : null],
    ["Parcela", (txn.installment_total ?? 0) > 1 ? `${txn.installment_no} de ${txn.installment_total}` : null],
    ["Origem", txn.source === "manual" ? null : SOURCE_LABELS[txn.source]],
    ["Observação", txn.notes],
  ];

  return (
    <Panel className="hidden lg:block w-[340px] flex-shrink-0 sticky top-[116px]">
      <div className="flex items-start gap-2">
        <h2 className="flex-1 min-w-0 text-[15px] font-semibold break-words">{displayName(txn)}</h2>
        <button onClick={onClose} aria-label="Fechar detalhes" className="w-8 h-8 -mt-1 -mr-1.5 flex items-center justify-center rounded-[9px] text-[var(--text-muted)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"><X size={16} /></button>
      </div>
      <div className={`text-[28px] font-semibold tracking-[-.03em] tabular-nums mt-1 ${income ? "text-[var(--accent)]" : ""}`}>{mask(formatBRL(txn.amount))}</div>

      <dl className="mt-4 pt-1 border-t border-[var(--border)] text-[13px]">
        {rows.filter(([, v]) => v).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-1.5">
            <dt className="text-[var(--text-secondary)] whitespace-nowrap">{label}</dt>
            <dd className="text-right break-words min-w-0">{value}</dd>
          </div>
        ))}
      </dl>

      {!transfer && values.some((v) => v > 0) && analytics && (
        <div className="mt-3 pt-4 border-t border-[var(--border)]">
          <div className="text-[12.5px] text-[var(--text-secondary)] mb-3">{txn.category_name} nos últimos meses</div>
          <div className="flex items-end gap-1.5 h-16">
            {values.map((v, i) => (
              <div key={i} className="flex-1 rounded-t-[4px]" title={mask(formatBRL(v))} style={{ height: `${Math.max(3, (v / max) * 100)}%`, background: i === values.length - 1 ? "var(--accent)" : "var(--border-strong)" }} />
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mt-5">
        {checkable && !txn.is_paid && <Button className="flex-1" loading={pay.isPending} onClick={() => pay.mutate(txn.id)}>{income ? "Recebi" : "Paguei"}</Button>}
        {!locked && <Button variant="secondary" className="flex-1" onClick={onEdit}><Pencil size={15} /> Editar</Button>}
        {checkable && txn.is_paid && <Button variant="secondary" loading={unpay.isPending} onClick={() => unpay.mutate(txn.id)} aria-label="Voltar para pendente" title="Voltar para pendente"><RotateCcw size={15} /></Button>}
        <Button variant="secondary" onClick={onRemove} aria-label="Excluir" title="Excluir"><Trash2 size={15} /></Button>
      </div>
    </Panel>
  );
}
