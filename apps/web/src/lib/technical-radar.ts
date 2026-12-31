import type { Bar, AssetIndicators } from "./market-api";

/** Leituras dos indicadores que o backend calcula. Descrevem o que aconteceu
 *  com o preço e nunca dizem "compre" ou "venda": recomendação de investimento
 *  exige registro na CVM, e três regras fixas não são uma. */

export type Tone = "up" | "down" | "warn" | "neutral";
export interface Reading { text: string; tone: Tone }

export function readRsi(rsi: number | null): Reading {
  if (rsi == null) return { text: "Sem dados no período", tone: "neutral" };
  if (rsi >= 70) return { text: "Subiu rápido demais", tone: "warn" };
  if (rsi <= 30) return { text: "Caiu rápido demais", tone: "warn" };
  return { text: "Sem exagero para nenhum lado", tone: "neutral" };
}

export function readMacd(now: number | null, previous: number | null): Reading {
  if (now == null) return { text: "Sem dados no período", tone: "neutral" };
  if (previous != null && previous <= 0 && now > 0) return { text: "Virou para alta agora", tone: "up" };
  if (previous != null && previous >= 0 && now < 0) return { text: "Virou para baixa agora", tone: "down" };
  return now >= 0 ? { text: "Força de alta", tone: "up" } : { text: "Força de baixa", tone: "down" };
}

/** Das cinco médias, quantas estão abaixo do último fechamento. */
export function movingAveragesAbove(lastClose: number, indicators: AssetIndicators): { above: number; total: number } {
  const last = [...indicators.sma, ...indicators.ema]
    .map((s) => s.points.filter((p) => p.value != null).at(-1)?.value)
    .filter((v): v is number => v != null);
  return { above: last.filter((v) => lastClose > v).length, total: last.length };
}

/** Desvio-padrão dos retornos diários dos últimos 30 pregões, em %. */
export function volatility30d(bars: Bar[]): number | null {
  const closes = bars.slice(-31).map((b) => b.close).filter((c) => c > 0);
  if (closes.length < 10) return null;
  const returns = closes.slice(1).map((c, i) => c / closes[i] - 1);
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  return Math.sqrt(returns.reduce((a, b) => a + (b - mean) ** 2, 0) / returns.length) * 100;
}

/** `tone` acompanha o preço: "up" subiu, "down" caiu. */
export interface Signal extends Reading { ticker: string }

/** O que mudou num ativo acompanhado. `null` quando não há nada a dizer, que é
 *  o caso na maior parte do tempo. */
export function signalOf(ticker: string, bars: Bar[], indicators: AssetIndicators): Signal | null {
  if (bars.length < 2) return null;
  const [before, last] = bars.slice(-2);
  const rsi = indicators.rsi.filter((p) => p.rsi != null).at(-1)?.rsi ?? null;
  if (rsi != null && rsi <= 30) return { ticker, tone: "down", text: `Caiu rápido nas últimas semanas (IFR em ${rsi.toFixed(0)})` };
  if (rsi != null && rsi >= 70) return { ticker, tone: "up", text: `Subiu rápido nas últimas semanas (IFR em ${rsi.toFixed(0)})` };
  const sma50 = indicators.sma.find((s) => s.period === 50)?.points.filter((p) => p.value != null).slice(-2) ?? [];
  if (sma50.length === 2) {
    const [prevAvg, avg] = sma50.map((p) => p.value as number);
    if (before.close <= prevAvg && last.close > avg) return { ticker, tone: "up", text: "Passou para cima da média de 50 dias" };
    if (before.close >= prevAvg && last.close < avg) return { ticker, tone: "down", text: "Caiu para baixo da média de 50 dias" };
  }
  return null;
}
