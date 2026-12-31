"use client";

import { useState } from "react";
import { Repeat } from "lucide-react";
import type { FinanceTransaction } from "@/lib/finance-api";
import { EmptyState } from "@/components/ui/EmptyState";
import { useMask } from "@/hooks/useMask";
import { formatDay } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { displayName } from "@/lib/transactions";

const LIMIT = 8;

/** Contas fixas e assinaturas do mês, do dia mais próximo ao mais distante. */
export function SubscriptionsSection({ transactions, onOpen }: { transactions: FinanceTransaction[]; onOpen: (txn: FinanceTransaction) => void }) {
  const mask = useMask();
  const [all, setAll] = useState(false);
  const items = transactions
    .filter((t) => t.transaction_type === "expense" && t.is_recurring_occurrence)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const total = items.reduce((sum, t) => sum + t.amount, 0);

  return (
    <div className="@container">
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h2 className="text-[14px] font-semibold">Contas fixas</h2>
        {items.length > 0 && <span className="text-[13px] tabular-nums text-[var(--text-secondary)]">{mask(formatBRL(total))} no mês</span>}
      </div>
      {items.length === 0 ? (
        <EmptyState size="sm" icon={Repeat} title="Nenhuma conta fixa neste mês" description="Ao lançar, escolha “Repete” e ela aparece aqui todo mês." />
      ) : (
        <>
          <ul className="grid @[480px]:grid-cols-2 gap-x-6 -mx-2">
            {(all ? items : items.slice(0, LIMIT)).map((t) => (
              <li key={t.id}>
                <button onClick={() => onOpen(t)} className="w-full flex items-center gap-3 px-2 py-2 rounded-[9px] text-left hover:bg-[var(--surface-2)]">
                  <span className="w-12 text-[12.5px] tabular-nums text-[var(--text-muted)] flex-shrink-0">{formatDay(t.due_date)}</span>
                  <span className="flex-1 min-w-0 truncate text-[13px]">{displayName(t)}</span>
                  <span className={`text-[13px] tabular-nums ${t.is_paid ? "text-[var(--text-muted)]" : "font-semibold"}`}>{mask(formatBRL(t.amount))}</span>
                </button>
              </li>
            ))}
          </ul>
          {items.length > LIMIT && (
            <button onClick={() => setAll((v) => !v)} className="h-8 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
              {all ? "Mostrar menos" : `Mais ${items.length - LIMIT}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
