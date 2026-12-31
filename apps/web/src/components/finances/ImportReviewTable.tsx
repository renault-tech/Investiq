"use client";

import type { ImportBatch } from "@/lib/import-api";
import type { FinanceCategory } from "@/lib/finance-api";
import { useUpdateImportRow } from "@/hooks/useImport";
import { formatDay } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { Select } from "@/components/ui/Select";

export function ImportReviewTable({ batch, categories }: { batch: ImportBatch; categories: FinanceCategory[] }) {
  const updateRow = useUpdateImportRow(batch.id);
  const editable = batch.status === "pending";
  const options = (type: "income" | "expense") => [
    { value: "", label: "Sem categoria" },
    ...categories.filter((c) => c.category_type === type && c.is_active).map((c) => ({ value: c.id, label: c.name, color: c.color ?? undefined })),
  ];
  const byType = { income: options("income"), expense: options("expense") };

  return (
    <ul className="divide-y divide-[var(--border)]">
      {batch.rows.map((row) => (
        <li key={row.id} className={`grid grid-cols-[24px_minmax(0,1fr)_auto] md:grid-cols-[24px_64px_minmax(0,1fr)_200px_120px] items-center gap-x-3 gap-y-1.5 py-2.5 ${row.is_selected ? "" : "text-[var(--text-muted)]"}`}>
          <input
            type="checkbox"
            checked={row.is_selected}
            disabled={!editable}
            onChange={(e) => updateRow.mutate({ rowId: row.id, input: { is_selected: e.target.checked } })}
            aria-label={`Incluir ${row.description}`}
            className="w-4 h-4 accent-[var(--accent)]"
          />
          <span className="hidden md:block text-[13px] text-[var(--text-secondary)] tabular-nums">{formatDay(row.transaction_date.slice(0, 10))}</span>
          <span className="min-w-0">
            <span className="block text-[14px] truncate" title={row.description}>{row.description}</span>
            <span className="block text-[12.5px] text-[var(--text-muted)]">
              <span className="md:hidden">{formatDay(row.transaction_date.slice(0, 10))}</span>
              {row.is_duplicate && <span className="text-[var(--warning)] max-md:before:content-['\2002']">parecido com um que já existe</span>}
            </span>
          </span>
          <span className={`md:order-last text-right text-[14px] font-medium tabular-nums whitespace-nowrap ${row.transaction_type === "income" && row.is_selected ? "text-[var(--accent)]" : ""}`}>
            {row.transaction_type === "expense" ? "−" : "+"}{formatBRL(row.amount)}
          </span>
          <span className="col-start-2 col-span-2 md:col-auto min-w-0">
            <Select
              ariaLabel={`Categoria de ${row.description}`}
              size="sm"
              disabled={!editable}
              value={row.category_id ?? ""}
              onChange={(v) => updateRow.mutate({ rowId: row.id, input: { category_id: v || null } })}
              options={byType[row.transaction_type]}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
