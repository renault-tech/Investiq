"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { useBudgets, useDeleteBudget, useUpsertBudget } from "@/hooks/useBudgets";
import { useAccounts } from "@/hooks/useAccounts";
import { useMask } from "@/hooks/useMask";
import { useFinanceScopeStore } from "@/store/useFinanceScopeStore";
import type { FinanceCategory } from "@/lib/finance-api";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { MoneyField } from "@/components/ui/MoneyField";
import { Select } from "@/components/ui/Select";
import { formatBRL } from "@/lib/money";

const ICON = "w-8 h-8 inline-flex items-center justify-center rounded-[9px] text-[var(--text-muted)] hover:bg-[var(--surface-3)]";

/** Limite mensal por categoria. Cada conta tem os seus; sem conta escolhida,
 *  valem os gerais. */
export function BudgetsSection({ categories }: { categories: FinanceCategory[] }) {
  const mask = useMask();
  const { data: budgets = [] } = useBudgets();
  const upsert = useUpsertBudget();
  const remove = useDeleteBudget();
  const activeId = useFinanceScopeStore((s) => s.activeAccountId);
  const { data: accounts = [] } = useAccounts();
  const account = accounts.find((a) => a.id === activeId);

  // "" = novo; id = editando aquela categoria; null = fechado.
  const [editing, setEditing] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState<number | null>(null);

  const used = new Set(budgets.map((b) => b.category_id));
  const available = categories.filter((c) => c.category_type === "expense" && c.is_active && !used.has(c.id));

  const open = (id: string, value: number | null) => { setEditing(id); setCategoryId(id); setAmount(value); };
  const save = () => {
    if (!categoryId || !amount || amount <= 0) return;
    upsert.mutate({ categoryId, amount }, { onSuccess: () => setEditing(null) });
  };

  const form = (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-wrap items-end gap-2 py-3">
      {editing === "" && (
        <div className="flex-1 min-w-[160px]">
          <Select label="Categoria" value={categoryId} onChange={setCategoryId} placeholder="Escolha" options={available.map((c) => ({ value: c.id, label: c.name }))} />
        </div>
      )}
      <div className="w-40"><MoneyField label="Limite por mês" value={amount} onChange={setAmount} autoFocus={editing !== ""} /></div>
      <Button type="submit" loading={upsert.isPending} disabled={!categoryId || !amount}>Salvar</Button>
      <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
    </form>
  );

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-2 min-h-9">
        <h2 className="text-[14px] font-semibold">
          Orçamentos{account && <span className="font-normal text-[var(--text-secondary)]"> de {account.name}</span>}
        </h2>
        {available.length > 0 && editing === null && <Button size="sm" variant="secondary" onClick={() => open("", null)}><Plus size={14} /> Novo</Button>}
      </div>
      {editing === "" && form}
      {budgets.length === 0 && editing === null ? (
        <EmptyState size="sm" icon={Wallet} title="Nenhum limite definido" description="Escolha uma categoria e quanto quer gastar nela por mês." />
      ) : (
        <ul className="flex flex-col gap-1">
          {budgets.map((b) => {
            const amountN = Number(b.amount), spent = Number(b.spent), ratio = amountN > 0 ? spent / amountN : 0;
            const over = ratio > 1;
            const near = !over && ratio >= 0.85;
            if (editing === b.category_id) return <li key={b.id}><span className="text-[13px] font-medium">{b.category_name}</span>{form}</li>;
            return (
              <li key={b.id} className="group py-1.5">
                <div className="flex items-center gap-2 text-[13px]">
                  <span className="flex-1 min-w-0 truncate">{b.category_name}</span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    <b className="font-medium text-[var(--text-primary)]">{mask(formatBRL(spent))}</b> de {mask(formatBRL(amountN))}
                  </span>
                  <span className="flex -mr-1.5">
                    <button className={`${ICON} hover:text-[var(--text-primary)]`} onClick={() => open(b.category_id, amountN)} aria-label={`Mudar limite de ${b.category_name}`}><Pencil size={14} /></button>
                    <button className={`${ICON} hover:text-[var(--danger)]`} onClick={() => remove.mutate(b.category_id)} aria-label={`Remover limite de ${b.category_name}`}><Trash2 size={14} /></button>
                  </span>
                </div>
                <div className="h-1.5 rounded-r-[4px] bg-[var(--surface-3)] overflow-hidden mt-0.5">
                  <div className="h-full rounded-r-[4px]" style={{ width: `${Math.min(100, ratio * 100)}%`, background: over ? "var(--danger)" : near ? "var(--warning)" : b.category_color ?? "var(--accent)" }} />
                </div>
                <div className={`text-[12.5px] mt-1 tabular-nums ${over ? "text-[var(--danger)]" : "text-[var(--text-muted)]"}`}>
                  {over ? `Passou ${mask(formatBRL(spent - amountN))}` : `Restam ${mask(formatBRL(amountN - spent))}`}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
