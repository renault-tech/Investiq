import type { PerformancePoint } from "./portfolio-api";

export interface WorthPoint { date: string; value: number; invested: number }

/** Soma as séries das carteiras por data. Cada carteira guarda o último valor
 *  conhecido: um dia sem registro numa delas não derruba o total. */
export function mergeSeries(list: PerformancePoint[][]): WorthPoint[] {
  const dates = [...new Set(list.flatMap((s) => s.map((p) => p.date)))].sort();
  const cursors = list.map((series) => ({ series: [...series].sort((a, b) => a.date.localeCompare(b.date)), i: 0, value: 0, invested: 0 }));
  return dates.map((date) => {
    let value = 0;
    let invested = 0;
    for (const c of cursors) {
      while (c.i < c.series.length && c.series[c.i].date <= date) {
        c.value = Number(c.series[c.i].total_value);
        c.invested = Number(c.series[c.i].total_invested);
        c.i += 1;
      }
      value += c.value;
      invested += c.invested;
    }
    return { date, value, invested };
  });
}

/** Quanto os investimentos renderam no período. Aporte não é ganho: compara o
 *  lucro (valor menos aplicado) no fim com o do começo. */
export function periodGain(points: WorthPoint[]): { amount: number; rate: number | null } | null {
  if (points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const amount = last.value - last.invested - (first.value - first.invested);
  // Base: o que já estava lá mais o que entrou no meio do caminho.
  const base = first.value + Math.max(0, last.invested - first.invested);
  return { amount, rate: base > 0 ? amount / base : null };
}
