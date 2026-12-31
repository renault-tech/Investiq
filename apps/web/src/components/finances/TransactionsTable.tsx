"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, ArrowUpDown, CreditCard as CardIcon, Landmark, Pencil, Receipt, Repeat, RotateCcw, Tag, Trash2 } from "lucide-react";
import type { FinanceTransaction } from "@/lib/finance-api";
import { useBulkTransactions, useCategories, usePayTransaction, useUnpayTransaction } from "@/hooks/useFinance";
import { useMask } from "@/hooks/useMask";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Menu, MenuItem } from "@/components/ui/Menu";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDay, monthLabel, relativeDay, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { displayName } from "@/lib/transactions";
import { useTransactionDialogs } from "./useTransactionDialogs";

export type SortKey = "day" | "description" | "amount";
export type SortDir = "asc" | "desc";

/** Ordenação das colunas, fora do componente para ser testada direto. O
 *  Number() em `amount` é defensivo: texto poria R$ 900 acima de R$ 1.000. */
export function sortTransactions(transactions: FinanceTransaction[], key: SortKey, dir: SortDir): FinanceTransaction[] {
  const rows = [...transactions];
  rows.sort((a, b) => {
    const cmp = key === "amount"
      ? Number(a.amount) - Number(b.amount)
      : key === "day"
        // Só o dia: a hora separaria lançamentos da mesma data e desfaria a ordem do servidor.
        ? a.day.slice(0, 10).localeCompare(b.day.slice(0, 10))
        : (a.description ?? "").localeCompare(b.description ?? "");
    return dir === "asc" ? cmp : -cmp;
  });
  return rows;
}

/** Marcar e desmarcar só faz sentido onde "pago" é uma pergunta: contas com
 *  vencimento, repetições e o que está pendente. Compra no cartão não: quem
 *  quita é o pagamento da fatura. */
export function hasCheckableStatus(txn: FinanceTransaction): boolean {
  if (txn.credit_card_id || txn.source === "invoice_payment" || txn.source === "balance_adjustment") return false;
  return !txn.is_paid || txn.is_recurring_occurrence || txn.due_date.slice(0, 10) !== txn.transaction_date.slice(0, 10);
}

const ICON = "w-8 h-8 inline-flex items-center justify-center rounded-[9px] text-[var(--text-muted)] hover:bg-[var(--surface-3)] transition-colors";

function SortHeader({ label, active, dir, onClick, className = "" }: { label: string; active: boolean; dir: SortDir; onClick: () => void; className?: string }) {
  return (
    <button onClick={onClick} className={`inline-flex items-center gap-1 h-8 font-medium hover:text-[var(--text-primary)] ${active ? "text-[var(--text-primary)]" : ""} ${className}`} aria-label={`Ordenar por ${label}`}>
      {label}
      <ArrowUpDown size={12} aria-hidden style={{ opacity: active ? 1 : 0.5, transform: active && dir === "asc" ? "scaleY(-1)" : undefined }} />
    </button>
  );
}

function Status({ txn, today }: { txn: FinanceTransaction; today: string }) {
  if (txn.credit_card_id && txn.transaction_type !== "transfer") {
    return <span className="text-[var(--text-muted)]">{txn.is_paid ? "fatura paga" : `fatura de ${monthLabel((txn.invoice_month ?? txn.due_date).slice(0, 7), { short: true })}`}</span>;
  }
  const income = txn.transaction_type === "income";
  if (txn.is_paid) return <span className="text-[var(--text-muted)]">{income ? "recebido" : txn.transaction_type === "transfer" ? "feita" : "pago"}</span>;
  const late = txn.due_date.slice(0, 10) < today;
  return (
    <span className="font-medium" style={{ color: late ? "var(--danger)" : "var(--warning)" }}>
      {late ? (income ? "era para " : "venceu ") : income ? "entra " : "vence "}{relativeDay(txn.due_date)}
    </span>
  );
}

interface TransactionsTableProps {
  transactions: FinanceTransaction[];
  isLoading: boolean;
  /** Presente = a linha abre os detalhes ao lado; ausente = abre a edição. */
  onRowClick?: (txn: FinanceTransaction) => void;
  selectedId?: string | null;
  defaultDir?: SortDir;
  empty?: { title: string; description?: string };
}

export function TransactionsTable({ transactions, isLoading, onRowClick, selectedId, defaultDir = "desc", empty }: TransactionsTableProps) {
  const mask = useMask();
  const pay = usePayTransaction();
  const unpay = useUnpayTransaction();
  const bulk = useBulkTransactions();
  const { data: categories = [] } = useCategories();
  const { edit, remove, dialogs } = useTransactionDialogs();
  const [sortKey, setSortKey] = useState<SortKey>("day");
  const [sortDir, setSortDir] = useState<SortDir>(defaultDir);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [working, setWorking] = useState(false);
  const today = todayISO();

  const sorted = useMemo(() => sortTransactions(transactions, sortKey, sortDir), [transactions, sortKey, sortDir]);
  // A seleção é o que está marcado E à vista: trocar de mês não pode deixar uma
  // ação em lote alcançar linha que saiu da tela.
  const selection = useMemo(() => sorted.filter((t) => checked.has(t.id)), [sorted, checked]);
  const showWallet = transactions.some((t) => t.bank_account_name || t.credit_card_name);

  const sort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir(key === "description" ? "asc" : "desc"); }
  };
  const toggle = (id: string) => setChecked((s) => { const next = new Set(s); if (!next.delete(id)) next.add(id); return next; });
  const runBulk = async (fn: (ids: string[]) => Promise<unknown>, rows = selection) => {
    setWorking(true);
    await fn(rows.map((t) => t.id));
    setWorking(false);
    setChecked(new Set());
  };

  if (isLoading) return <div className="flex flex-col gap-2">{Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>;
  if (transactions.length === 0) {
    return <EmptyState icon={Receipt} title={empty?.title ?? "Nenhuma transação neste mês"} description={empty?.description ?? "Lance uma receita ou despesa para começar."} />;
  }

  const payable = selection.filter((t) => !t.is_paid && hasCheckableStatus(t));
  const types = new Set(selection.map((t) => t.transaction_type));
  const bulkType = types.size === 1 && !types.has("transfer") ? [...types][0] : null;

  return (
    <div>
      {selection.length > 0 && (
        <div className="sticky top-[116px] z-20 glass-pop flex flex-wrap items-center gap-2 px-3.5 py-2 mb-2 rounded-[12px] text-[13px]" role="toolbar" aria-label="Ações para os selecionados">
          <span className="font-medium mr-auto">
            {selection.length} {selection.length === 1 ? "selecionado" : "selecionados"}
            <span className="ml-2 tabular-nums text-[var(--text-secondary)]">{mask(formatBRL(selection.reduce((s, t) => s + (t.transaction_type === "income" ? t.amount : t.transaction_type === "expense" ? -t.amount : 0), 0)))}</span>
          </span>
          {payable.length > 0 && <Button size="sm" variant="secondary" disabled={working} onClick={() => runBulk(bulk.pay, payable)}>Marcar como pago</Button>}
          {bulkType && (
            <Menu trigger={<Button size="sm" variant="secondary" disabled={working}><Tag size={14} /> Categoria</Button>}>
              <div className="max-h-72 overflow-y-auto">
                {categories.filter((c) => c.is_active && c.category_type === bulkType).map((c) => (
                  <MenuItem key={c.id} onSelect={() => runBulk((ids) => bulk.categorize(ids, c.id))}>{c.name}</MenuItem>
                ))}
              </div>
            </Menu>
          )}
          <Button size="sm" variant="secondary" disabled={working} onClick={() => runBulk(bulk.remove)}><Trash2 size={14} /> Excluir</Button>
          <Button size="sm" variant="ghost" disabled={working} onClick={() => setChecked(new Set())}>Limpar</Button>
        </div>
      )}

      <table className="density-table w-full text-[14px]">
        <thead>
          <tr className="text-left text-[12.5px] text-[var(--text-secondary)] border-b border-[var(--border)]">
            <th className="hidden md:table-cell w-9 pl-1">
              <label className="-ml-2 w-9 h-9 flex items-center justify-center cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4"
                  checked={selection.length === sorted.length}
                  ref={(el) => { if (el) el.indeterminate = selection.length > 0 && selection.length < sorted.length; }}
                  onChange={() => setChecked(selection.length === sorted.length ? new Set() : new Set(sorted.map((t) => t.id)))}
                  aria-label="Selecionar todas"
                />
              </label>
            </th>
            <th className="w-[76px] pr-2"><SortHeader label="Data" active={sortKey === "day"} dir={sortDir} onClick={() => sort("day")} /></th>
            <th className="pr-3"><SortHeader label="Descrição" active={sortKey === "description"} dir={sortDir} onClick={() => sort("description")} /></th>
            {showWallet && <th className="hidden lg:table-cell pr-3 font-medium">Conta ou cartão</th>}
            <th className="hidden sm:table-cell pr-3 font-medium">Situação</th>
            <th className="text-right"><SortHeader label="Valor" active={sortKey === "amount"} dir={sortDir} onClick={() => sort("amount")} className="ml-auto" /></th>
            <th className="hidden md:table-cell w-[176px]"><span className="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((t) => {
            const name = displayName(t);
            const income = t.transaction_type === "income";
            const transfer = t.transaction_type === "transfer";
            const checkable = hasCheckableStatus(t);
            const open = () => (onRowClick ? onRowClick(t) : edit(t));
            return (
              <tr
                key={t.id}
                onClick={open}
                className={`group border-b border-[var(--border)] last:border-0 cursor-pointer transition-colors ${selectedId === t.id || checked.has(t.id) ? "bg-[var(--surface-3)]" : "hover:bg-[var(--surface-2)]"}`}
              >
                <td className="hidden md:table-cell pl-1" onClick={(e) => e.stopPropagation()}>
                  <label className="-ml-2 w-9 h-9 flex items-center justify-center cursor-pointer">
                    <input type="checkbox" className="w-4 h-4" checked={checked.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Selecionar ${name}`} />
                  </label>
                </td>
                <td className="py-2.5 pr-2 whitespace-nowrap tabular-nums text-[12.5px] text-[var(--text-secondary)]">
                  {formatDay(t.day)}
                </td>
                <td className="py-2.5 pr-3 max-w-0 w-full sm:w-auto sm:max-w-[420px]">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{name}</span>
                    {t.is_recurring_occurrence && <Repeat size={13} className="flex-shrink-0 text-[var(--text-muted)]" aria-label="Recorrente" />}
                    {transfer && <ArrowLeftRight size={13} className="flex-shrink-0 text-[var(--text-muted)]" aria-label="Transferência" />}
                    {(t.installment_total ?? 0) > 1 && <span className="flex-shrink-0 text-[12px] tabular-nums text-[var(--text-muted)]">{t.installment_no}/{t.installment_total}</span>}
                  </span>
                  <span className="flex items-center gap-1.5 text-[12.5px] text-[var(--text-muted)] min-w-0">
                    {!transfer && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: t.category_color ?? "var(--border-strong)" }} aria-hidden />}
                    <span className="truncate">{transfer ? "Entre contas" : t.category_name ?? "Sem categoria"}</span>
                    <span className="sm:hidden whitespace-nowrap before:content-[''] before:inline-block before:w-1 before:h-1 before:rounded-full before:bg-current before:opacity-60 before:mr-1.5 before:align-middle"><Status txn={t} today={today} /></span>
                  </span>
                </td>
                {showWallet && (
                  <td className="hidden lg:table-cell pr-3 max-w-[200px]">
                    <span className="flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
                      {t.credit_card_name && !transfer ? <CardIcon size={14} className="flex-shrink-0" aria-hidden /> : t.bank_account_name && <Landmark size={14} className="flex-shrink-0" aria-hidden />}
                      <span className="truncate">
                        {transfer && (t.to_bank_account_name || t.credit_card_name)
                          ? `${t.bank_account_name ?? "Fora do app"} → ${t.to_bank_account_name ?? t.credit_card_name}`
                          : t.credit_card_name ?? t.bank_account_name ?? ""}
                      </span>
                    </span>
                  </td>
                )}
                <td className="hidden sm:table-cell pr-3 whitespace-nowrap text-[13px]"><Status txn={t} today={today} /></td>
                <td className={`text-right whitespace-nowrap tabular-nums font-medium ${income ? "text-[var(--accent)]" : transfer ? "text-[var(--text-secondary)]" : ""}`}>
                  {mask(`${income ? "+" : transfer ? "" : "−"}${formatBRL(t.amount)}`)}
                </td>
                <td className="hidden md:table-cell text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  {checkable && !t.is_paid && (
                    <Button size="sm" variant="secondary" className="mr-1" disabled={pay.isPending} onClick={() => pay.mutate(t.id)} aria-label={`${income ? "Marcar como recebido" : "Marcar como pago"}: ${name}`}>
                      {income ? "Receber" : "Pagar"}
                    </Button>
                  )}
                  {checkable && t.is_paid && (
                    <button className={`${ICON} hover:text-[var(--text-primary)]`} onClick={() => unpay.mutate(t.id)} aria-label={`Voltar para pendente: ${name}`} title="Voltar para pendente"><RotateCcw size={15} /></button>
                  )}
                  {t.source !== "invoice_payment" && t.source !== "balance_adjustment" && (
                    <button className={`${ICON} hover:text-[var(--text-primary)]`} onClick={() => edit(t)} aria-label={`Editar ${name}`} title="Editar"><Pencil size={15} /></button>
                  )}
                  <button className={`${ICON} hover:text-[var(--danger)]`} onClick={() => remove(t)} aria-label={`Excluir ${name}`} title="Excluir"><Trash2 size={15} /></button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {dialogs}
    </div>
  );
}
