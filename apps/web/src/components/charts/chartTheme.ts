import type { PerformancePeriod } from "@/lib/portfolio-api";

// Vive aqui (não em PortfolioEvolutionChart.tsx) de propósito: esse arquivo
// não importa recharts, então um seletor de período pode importar só a
// lista de opções sem arrastar o chunk do gráfico junto — o componente em
// si é carregado sob demanda via next/dynamic.
export const PERIODS: { value: PerformancePeriod; label: string }[] = [
  { value: "1m", label: "1m" },
  { value: "3m", label: "3m" },
  { value: "6m", label: "6m" },
  { value: "1y", label: "1a" },
  { value: "2y", label: "2a" },
  { value: "max", label: "máx" },
];

// Paleta categórica fixa (validada p/ CVD e contraste em light #FFF e dark #0F172A).
// Ordem fixa — nunca ciclar: a fatia N usa sempre CATEGORICAL[N].
export const CATEGORICAL = [
  "#2563EB", // azul
  "#059669", // esmeralda
  "#7C3AED", // violeta
  "#D97706", // âmbar
  "#0891B2", // ciano
  "#DB2777", // rosa
] as const;

export const MAX_SLICES = 6; // além disso, agregar em "Outros"

export const ASSET_TYPE_LABELS: Record<string, string> = {
  stock: "Ações",
  stock_br: "Ações BR",
  stock_us: "Ações EUA",
  fii: "FIIs",
  reit: "REITs",
  etf: "ETFs",
  crypto: "Cripto",
  commodity: "Commodities",
  fixed_income_br: "Renda Fixa",
  cash: "Caixa/Reserva",
  other: "Outros",
};

export function assetTypeLabel(type: string): string {
  return ASSET_TYPE_LABELS[type] ?? type;
}

/** Arredonda para reais inteiros acima de mil — desejável em eixo de gráfico,
 * onde os centavos são ruído. Para extrato, saldo e qualquer número que o
 * usuário vá conferir contra o banco, use formatBRLExact. */
export function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: value >= 1000 ? 0 : 2,
  });
}

/** Sempre com centavos. R$ 1.234,50 não pode virar "R$ 1.235" num livro-caixa. */
export function formatBRLExact(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Para valores em moeda estrangeira (ex.: patrimônio internacional em USD). */
export function formatCurrencyExact(value: number, currency: string): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatBRLCompact(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `R$ ${(value / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (Math.abs(value) >= 1_000) return `R$ ${(value / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`;
  return formatBRL(value);
}

export function formatPct(fraction: number): string {
  return `${(fraction * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

/** Divisões redondas para o eixo (70, 80, 90 mil), da que fica logo abaixo
 *  do menor valor à que fica logo acima do maior. */
export function axisTicks(values: number[], count = 4): number[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  const rough = (max - min || Math.abs(max) || 1) / count;
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * base >= rough * 0.999) ?? 10) * base;
  const ticks: number[] = [];
  const first = Math.floor(min / step);
  // Um valor só, ou nenhum movimento, ainda precisa de uma faixa para aparecer.
  for (let i = first; i <= Math.max(Math.ceil(max / step), first + 1); i++) ticks.push(Math.round(i * step * 100) / 100);
  return ticks;
}
