import { describe, expect, it } from "vitest";
import { signalOf } from "./technical-radar";
import { closedSales } from "./trade-journal";
import type { InvestmentTransaction } from "./portfolio-api";

let n = 0;
const tx = (transaction_type: string, quantity: number, unit_price: number, transaction_date: string, over = {}) =>
  ({ id: String(++n), position_id: "p", transaction_type, quantity, unit_price, fees: 0, fx_rate: 1, transaction_date, ...over }) as InvestmentTransaction;

describe("resultado das vendas", () => {
  it("usa o preço médio, com as taxas das duas pontas", () => {
    const [sale] = closedSales("X", [tx("buy", 100, 10, "2026-01-01"), tx("buy", 100, 20, "2026-02-01", { fees: 100 }), tx("sell", 100, 18, "2026-03-01", { fees: 50 })]);
    expect(sale.result).toBe(200); // 1800 - 50 - (3100 / 2)
  });
  it("desdobramento não vira prejuízo", () => {
    const [sale] = closedSales("X", [tx("buy", 100, 40, "2026-01-01"), tx("split", 100, 0, "2026-02-01"), tx("sell", 200, 22, "2026-03-01")]);
    expect(sale.result).toBe(400);
    expect(sale.resultPct).toBeCloseTo(10);
  });
  it("ignora venda sem compra lançada e converte pelo câmbio de cada data", () => {
    expect(closedSales("X", [tx("sell", 10, 5, "2026-01-01")])).toEqual([]);
    expect(closedSales("X", [tx("buy", 1, 100, "2026-01-01", { fx_rate: 5 }), tx("sell", 1, 100, "2026-02-01", { fx_rate: 6 })])[0].result).toBe(100);
  });
});

describe("sinais", () => {
  const bar = (close: number) => ({ date: "2026-01-01", open: close, high: close, low: close, close, volume: 1 });
  const indicators = (rsi: number, avg: number[]) => ({ ticker: "X", rsi: [{ date: "", rsi }], macd: [], bollinger: [], ema: [], sma: [{ period: 50, points: avg.map((value) => ({ date: "", value })) }] });
  it("só fala quando algo mudou, e sem mandar comprar ou vender", () => {
    expect(signalOf("X", [bar(9), bar(10)], indicators(50, [8, 8]))).toBeNull();
    const all = [indicators(25, []), indicators(75, []), indicators(50, [9.5, 9.5])].map((i) => signalOf("X", [bar(9), bar(10)], i));
    expect(all.every((s) => s && !/compr|vend/i.test(s.text))).toBe(true);
  });
});
