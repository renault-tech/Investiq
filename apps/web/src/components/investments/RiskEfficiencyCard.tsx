"use client";

import { formatDecimal, formatPercent } from "@/lib/number-format";
import type { BenchmarkPoint } from "@/lib/portfolio-api";
import { computeRiskMetrics } from "@/lib/portfolio-risk";

export function RiskEfficiencyCard({ benchmark }: { benchmark: BenchmarkPoint[] }) {
  const { sharpe, volatilityPct, maxDrawdownPct, beta } = computeRiskMetrics(benchmark);
  const rows = [
    { label: "Maior queda", term: "drawdown", value: maxDrawdownPct === null ? null : formatPercent(maxDrawdownPct, 1), hint: "Do ponto mais alto ao mais baixo no período." },
    { label: "Oscilação", term: "volatilidade anual", value: volatilityPct === null ? null : formatPercent(volatilityPct, 1), hint: "Quanto o valor costuma variar em um ano." },
    { label: "Retorno pelo risco", term: "Sharpe", value: sharpe === null ? null : formatDecimal(sharpe, 2), hint: sharpe === null ? "" : sharpe >= 1 ? "Acima de 1: o ganho compensou a oscilação." : sharpe >= 0 ? "Abaixo de 1: rendeu pouco para o que oscilou." : "Negativo: rendeu menos que o CDI." },
    { label: "Acompanha a bolsa", term: "beta", value: beta === null ? null : formatDecimal(beta, 2), hint: beta === null ? "" : `Quando o Ibovespa cai 10%, a carteira tende a ${beta >= 0 ? "cair" : "subir"} ${formatDecimal(Math.abs(beta) * 10, 1)}%.` },
  ].filter((r) => r.value !== null);

  return (
    <div>
      <h2 className="text-[14px] font-semibold">Risco</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-[var(--text-secondary)]">Precisa de alguns dias de histórico para calcular.</p>
      ) : (
        <dl className="mt-2 divide-y divide-[var(--border)]">
          {rows.map((r) => (
            <div key={r.label} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[13.5px]">{r.label} <span className="text-[12.5px] text-[var(--text-muted)]">({r.term})</span></dt>
                <dd className="text-[15px] font-semibold tabular-nums">{r.value}</dd>
              </div>
              <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">{r.hint}</p>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
