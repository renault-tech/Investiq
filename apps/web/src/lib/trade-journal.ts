import type { InvestmentTransaction } from "./portfolio-api";

export interface ClosedSale {
  key: string;
  ticker: string;
  quantity: number;
  /** Resultado em reais, já sem as taxas da compra e da venda. */
  result: number;
  /** Sobre o custo do que foi vendido, em %. */
  resultPct: number | null;
  date: string;
}

/** Vendas com o resultado pelo preço médio, a mesma regra da tela de Impostos:
 *  a mesma venda não pode mostrar dois lucros diferentes. Desdobramento e
 *  bonificação aumentam a quantidade sem mexer no custo total. */
export function closedSales(ticker: string, transactions: InvestmentTransaction[]): ClosedSale[] {
  const ordered = [...transactions].sort(
    (a, b) => a.transaction_date.localeCompare(b.transaction_date) || Number(a.transaction_type === "sell") - Number(b.transaction_type === "sell")
  );
  let held = 0, cost = 0;
  const sales: ClosedSale[] = [];
  for (const t of ordered) {
    const fx = t.fx_rate || 1;
    if (t.transaction_type === "buy") {
      held += t.quantity;
      cost += (t.quantity * t.unit_price + t.fees) * fx;
    } else if ((t.transaction_type === "split" || t.transaction_type === "bonus") && held > 0) {
      held += t.quantity;
      if (t.transaction_type === "bonus") cost += t.quantity * t.unit_price * fx;
    } else if (t.transaction_type === "sell" && held > 0) {
      const quantity = Math.min(t.quantity, held);
      const share = (cost * quantity) / held;
      const result = (quantity * t.unit_price - t.fees) * fx - share;
      sales.push({ key: t.id, ticker, quantity, result, resultPct: share > 0 ? (result / share) * 100 : null, date: t.transaction_date });
      held -= quantity;
      cost -= share;
    }
  }
  return sales;
}
