"use client";

import type { CategorySummary } from "@/lib/finance-api";
import { useMask } from "@/hooks/useMask";
import { budgetRule } from "@/lib/budget-rule";
import { formatBRL } from "@/lib/money";

/** Regra 50/30/20: quanto da receita foi para necessidades, desejos e reserva.
 *  O risco marca a meta de cada faixa. */
export function BudgetRuleCard({ income, byCategory, onClassify }: { income: number; byCategory: CategorySummary[]; onClassify: () => void }) {
  const mask = useMask();
  const rule = budgetRule(income, byCategory);
  if (!rule) return <p className="text-[13px] text-[var(--text-secondary)]">Lance as receitas do mês para comparar com a regra.</p>;

  return (
    <div className="flex flex-col gap-4">
      {rule.slices.map((s) => {
        const pct = Math.round(s.pct * 100);
        const off = s.id === "savings" ? s.pct < s.target - 0.005 : s.pct > s.target + 0.005;
        const diff = Math.abs(s.value - s.goal);
        return (
          <div key={s.id} title={s.hint}>
            <div className="flex items-baseline gap-2 text-[13px]">
              <span className="flex-1">{s.label}</span>
              <span className="tabular-nums font-semibold">{pct}%</span>
              <span className="tabular-nums text-[12.5px] text-[var(--text-muted)]">meta {s.target * 100}%</span>
            </div>
            <div className="relative h-2 mt-1.5 rounded-r-[4px] bg-[var(--surface-3)]">
              <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${Math.min(100, s.pct * 100)}%`, background: off ? "var(--warning)" : "var(--accent)" }} />
              <span className="absolute -top-1 -bottom-1 w-[2px] rounded bg-[var(--text-primary)]" style={{ left: `calc(${s.target * 100}% - 1px)` }} aria-hidden />
            </div>
            <div className="text-[12.5px] text-[var(--text-muted)] tabular-nums mt-1.5">
              {mask(formatBRL(s.value))}
              {off && `, ${mask(formatBRL(diff))} ${s.id === "savings" ? "abaixo" : "acima"} da meta`}
            </div>
          </div>
        );
      })}
      {rule.unclassified > 0 && (
        <button onClick={onClassify} className="self-start min-h-8 text-left text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline decoration-[var(--border-strong)] underline-offset-4">
          {mask(formatBRL(rule.unclassified))} em categorias sem grupo
        </button>
      )}
    </div>
  );
}
