"use client";

import { useState } from "react";
import type { CategoryMatrixRow } from "@/lib/analytics-api";
import { useMask } from "@/hooks/useMask";
import { monthLabel } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

const LIMIT = 10;

/** Gasto de cada categoria mês a mês. A intensidade compara todas as células
 *  entre si, então o tom mais forte é o maior gasto do período. */
export function CategoryMonths({ months, rows }: { months: string[]; rows: CategoryMatrixRow[] }) {
  const mask = useMask();
  const [all, setAll] = useState(false);
  const ranked = rows.map((r) => ({ ...r, total: r.values.reduce((s, v) => s + v, 0) })).filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  const max = Math.max(1, ...ranked.flatMap((r) => r.values));
  const shown = all ? ranked : ranked.slice(0, LIMIT);

  if (ranked.length === 0) return <p className="text-[13.5px] text-[var(--text-secondary)] py-8 text-center">Nenhuma despesa no período.</p>;

  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-[13px] border-separate border-spacing-1 tabular-nums">
        <thead className="text-[12.5px] text-[var(--text-secondary)]">
          <tr>
            <th className="text-left font-medium pb-1 sticky left-0">Categoria</th>
            {months.map((m) => <th key={m} className="text-right font-medium px-2.5 pb-1 whitespace-nowrap">{monthLabel(m, { short: true })}</th>)}
            <th className="text-right font-medium pl-3 pb-1">Total</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.category_id ?? "none"}>
              <th scope="row" className="text-left font-normal pr-3 whitespace-nowrap">
                <span className="inline-flex items-center gap-2">
                  <i className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: row.category_color ?? "var(--text-muted)" }} aria-hidden />
                  {row.category_name}
                </span>
              </th>
              {row.values.map((value, i) => (
                <td
                  key={months[i]}
                  className={`px-2.5 h-9 text-right whitespace-nowrap rounded-[7px] ${value > 0 ? "" : "text-[var(--text-muted)]"}`}
                  style={value > 0 ? { background: `color-mix(in srgb, var(--accent) ${Math.round(5 + (value / max) * 27)}%, transparent)` } : undefined}
                >
                  {value > 0 ? mask(formatBRL(value)) : "0"}
                </td>
              ))}
              <td className="pl-3 text-right font-semibold whitespace-nowrap">{mask(formatBRL(row.total))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {ranked.length > LIMIT && (
        <button onClick={() => setAll((v) => !v)} className="mt-1 px-1 h-8 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
          {all ? "Mostrar menos" : `Mais ${ranked.length - LIMIT}`}
        </button>
      )}
    </div>
  );
}
