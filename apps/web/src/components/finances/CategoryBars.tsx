"use client";

import { useState } from "react";
import { PieChart } from "lucide-react";
import type { CategorySummary } from "@/lib/finance-api";
import { EmptyState } from "@/components/ui/EmptyState";
import { useMask } from "@/hooks/useMask";
import { formatBRL } from "@/lib/money";

/** Gasto por categoria, da maior para a menor. Com `onSelect`, a linha filtra a
 *  lista de lançamentos. */
export function CategoryBars({ byCategory, selected, onSelect, limit = 6 }: {
  byCategory: CategorySummary[]; selected?: string; onSelect?: (categoryId: string) => void; limit?: number;
}) {
  const mask = useMask();
  const [all, setAll] = useState(false);
  if (byCategory.length === 0) return <EmptyState size="sm" icon={PieChart} title="Nenhuma despesa neste mês" />;

  const max = Math.max(...byCategory.map((c) => c.value), 1);
  const rows = all ? byCategory : byCategory.slice(0, limit);
  const rest = byCategory.length - rows.length;

  return (
    <div className="flex flex-col gap-0.5 -mx-2">
      {rows.map((c) => {
        const active = !!selected && selected === c.category_id;
        const body = (
          <>
            <span className="flex items-baseline gap-2 text-[13px]">
              <span className="flex-1 min-w-0 truncate">{c.category_name}</span>
              <span className="tabular-nums text-[var(--text-muted)] text-[12.5px]">{Math.round(c.pct * 100)}%</span>
              <span className="tabular-nums font-medium">{mask(formatBRL(c.value))}</span>
            </span>
            <span className="block h-1.5 mt-1.5 rounded-r-[4px]" style={{ width: `${Math.max(1, (c.value / max) * 100)}%`, background: c.category_color ?? "var(--text-muted)" }} />
          </>
        );
        const cls = `block w-full text-left px-2 py-1.5 rounded-[9px] ${active ? "bg-[var(--surface-3)]" : ""}`;
        return onSelect && c.category_id ? (
          <button key={c.category_id} onClick={() => onSelect(active ? "" : c.category_id!)} aria-pressed={active} className={`${cls} hover:bg-[var(--surface-2)]`}>{body}</button>
        ) : (
          <div key={c.category_id ?? c.category_name} className={cls}>{body}</div>
        );
      })}
      {(rest > 0 || all) && byCategory.length > limit && (
        <button onClick={() => setAll((v) => !v)} className="self-start px-2 h-8 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
          {all ? "Mostrar menos" : `Mais ${rest} ${rest === 1 ? "categoria" : "categorias"}`}
        </button>
      )}
    </div>
  );
}
