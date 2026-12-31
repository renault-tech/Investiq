import type { BenchmarkPoint } from "./portfolio-api";

export interface RiskMetrics {
  sharpe: number | null;
  volatilityPct: number | null;
  maxDrawdownPct: number | null;
  beta: number | null;
}

/** Retorno entre pontos seguidos de uma série "% acumulado desde o início". */
function dailyReturns(cumulativePct: (number | null)[]): number[] {
  const returns: number[] = [];
  for (let i = 1; i < cumulativePct.length; i++) {
    const prev = cumulativePct[i - 1];
    const curr = cumulativePct[i];
    if (prev == null || curr == null || prev <= -100) continue;
    returns.push((1 + curr / 100) / (1 + prev / 100) - 1);
  }
  return returns;
}

function stdev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

/** Risco da carteira a partir da rentabilidade acumulada do gráfico. A maior
 *  queda também sai dela, e não do valor em reais: um saque de R$ 20 mil
 *  diminui o valor da carteira sem ninguém ter perdido dinheiro. */
export function computeRiskMetrics(benchmark: BenchmarkPoint[]): RiskMetrics {
  if (benchmark.length < 3) return { sharpe: null, volatilityPct: null, maxDrawdownPct: null, beta: null };

  const portfolioReturns = dailyReturns(benchmark.map((b) => b.portfolio_pct));
  const cdiReturns = dailyReturns(benchmark.map((b) => b.cdi_pct));
  const ibovReturns = dailyReturns(benchmark.map((b) => b.ibov_pct));

  const volDaily = stdev(portfolioReturns);
  const volatilityPct = volDaily * Math.sqrt(252) * 100;

  const meanPortfolio = portfolioReturns.reduce((a, b) => a + b, 0) / (portfolioReturns.length || 1);
  const meanCdi = cdiReturns.length > 0 ? cdiReturns.reduce((a, b) => a + b, 0) / cdiReturns.length : 0;
  const excessAnnual = (meanPortfolio - meanCdi) * 252;
  const sharpe = volatilityPct > 0 ? excessAnnual / (volatilityPct / 100) : null;

  let beta: number | null = null;
  if (ibovReturns.length === portfolioReturns.length && ibovReturns.length > 1) {
    const meanIbov = ibovReturns.reduce((a, b) => a + b, 0) / ibovReturns.length;
    let covariance = 0;
    let varianceIbov = 0;
    for (let i = 0; i < ibovReturns.length; i++) {
      covariance += (portfolioReturns[i] - meanPortfolio) * (ibovReturns[i] - meanIbov);
      varianceIbov += (ibovReturns[i] - meanIbov) ** 2;
    }
    beta = varianceIbov > 0 ? covariance / varianceIbov : null;
  }

  let peak = 1;
  let worst = 0;
  for (const point of benchmark) {
    const level = 1 + point.portfolio_pct / 100;
    peak = Math.max(peak, level);
    worst = Math.min(worst, level / peak - 1);
  }
  const maxDrawdownPct = worst * 100;

  return { sharpe, volatilityPct, maxDrawdownPct, beta };
}
