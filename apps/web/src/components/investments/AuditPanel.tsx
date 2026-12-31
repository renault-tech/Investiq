"use client";

import { useState } from "react";
import { Check, ChevronDown, TriangleAlert } from "lucide-react";
import { usePortfolioAudit, useRepairPortfolioFx } from "@/hooks/usePortfolioAudit";
import { useMask } from "@/hooks/useMask";
import { formatBRL } from "@/lib/money";
import { formatDecimal, formatQuantity } from "@/lib/number-format";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";

/** A conta aberta de cada ativo: quantidade × preço × câmbio. Mostra de olho qual
 *  linha está fora de escala, quase sempre uma vírgula digitada errado. */
export function AuditPanel({ portfolioId }: { portfolioId: string }) {
  const mask = useMask();
  const [open, setOpen] = useState(false);
  const { data: audit, isLoading } = usePortfolioAudit(portfolioId);
  const repair = useRepairPortfolioFx(portfolioId);
  const issues = audit?.issue_count ?? 0;

  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)]">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-3 px-5 min-h-14 text-left">
        <span className="flex-1">
          <span className="text-[14px] font-semibold">Conferir os números</span>
          <span className="hidden sm:inline ml-2.5 text-[12.5px] text-[var(--text-muted)]">quantidade × preço × câmbio de cada ativo</span>
        </span>
        {issues > 0 && <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--warning)]"><TriangleAlert size={15} aria-hidden />{issues === 1 ? "1 a corrigir" : `${issues} a corrigir`}</span>}
        <ChevronDown size={18} aria-hidden className={`text-[var(--text-muted)] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="px-5 pb-5">
          {isLoading || !audit ? <Skeleton className="h-32" /> : audit.positions.length === 0 ? <p className="text-[13.5px] text-[var(--text-muted)]">Nenhum ativo nesta carteira.</p> : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-[13.5px] tabular-nums">
                  <thead>
                    <tr className="text-right text-[12.5px] text-[var(--text-secondary)] border-b border-[var(--border)] [&>th]:font-normal [&>th]:px-3 [&>th]:py-2">
                      <th scope="col" className="text-left !pl-0">Ativo</th><th scope="col">Quantidade</th><th scope="col">Preço</th><th scope="col">Câmbio</th><th scope="col">Valor</th><th scope="col" className="!pr-0">Custo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audit.positions.map((p) => (
                      <tr key={p.position_id} className="text-right align-top border-b border-[var(--border)] [&>td]:px-3 [&>td]:py-2.5">
                        <td className="text-left !pl-0">
                          <span className="font-medium">{p.ticker}</span> <span className="text-[12.5px] text-[var(--text-muted)]">{p.currency}</span>
                          {p.issues.map((i) => <p key={i.code} className="mt-1 max-w-[420px] text-[12.5px] leading-snug text-[var(--warning)]">{i.message}</p>)}
                        </td>
                        <td>{mask(formatQuantity(p.quantity))}</td><td>{formatDecimal(p.price_native)}</td><td>{formatDecimal(p.fx_rate, 4)}</td><td>{mask(formatBRL(p.market_value_brl))}</td><td className="!pr-0">{mask(formatBRL(p.cost_basis_brl))}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="text-right font-semibold [&>td]:px-3 [&>td]:pt-3"><td className="text-left !pl-0" colSpan={4}>Total</td><td>{mask(formatBRL(audit.total_market_value_brl))}</td><td className="!pr-0">{mask(formatBRL(audit.total_cost_basis_brl))}</td></tr>
                  </tfoot>
                </table>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-[640px] text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {issues > 0 ? "Há compras em moeda estrangeira gravadas sem câmbio. Corrigir usa a cotação do dia de cada uma e refaz o preço médio." : <><Check size={15} aria-hidden className="inline -mt-0.5 mr-1.5 text-[var(--accent)]" />Os números batem. Se o gráfico mostrar um salto estranho em algum dia, refaça o histórico.</>}
                </p>
                <Button size="sm" variant={issues > 0 ? "primary" : "secondary"} loading={repair.isPending} onClick={() => repair.mutate()}>{issues > 0 ? "Corrigir câmbio" : "Refazer histórico"}</Button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
