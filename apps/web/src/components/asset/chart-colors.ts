export interface ChartLayers { sma: boolean; ema: boolean; bollinger: boolean; rsi: boolean; macd: boolean }

/** Fixas nos dois temas: o canvas da biblioteca não lê variáveis de CSS, e a
 *  legenda precisa bater com a linha desenhada. */
export const SMA_COLORS: Record<number, string> = { 20: "#8B6CF0", 50: "#D97706", 200: "#0E9FBF" };
export const EMA_COLORS: Record<number, string> = { 9: "#E0559B", 21: "#5B8DEF" };
export const BAND_COLOR = "#7C8798";
export const RSI_COLOR = "#8B6CF0";
export const MACD_COLORS = { line: "#5B8DEF", signal: "#D97706" };
