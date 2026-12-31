import type { FinanceTransaction } from "./finance-api";
import { fromISODate, todayISO } from "./dates";

export interface MonthOutlook {
  phase: "past" | "current" | "future";
  /** Já saiu: despesas pagas. */
  paid: number;
  /** Ainda vai sair e já se sabe: contas, faturas, assinaturas em aberto. */
  pending: number;
  /** Ritmo do gasto solto (mercado, farmácia…), por dia. */
  pacePerDay: number;
  daysLeft: number;
  /** paid + pending + o que o ritmo ainda deve somar até o fim do mês. */
  projected: number;
  income: number;
  incomePending: number;
}

/** Como o mês deve fechar.
 *
 *  Aluguel e assinatura entram uma vez, pelo valor que têm. Só o gasto solto é
 *  projetado pelo ritmo: multiplicar o total do mês pelos dias corridos contava
 *  as contas fixas várias vezes e assustava à toa no começo do mês. Compra no
 *  cartão também fica fora do ritmo, porque só pesa quando a fatura vence. */
export function monthOutlook(transactions: FinanceTransaction[], month: string, today = todayISO()): MonthOutlook {
  const [year, mon] = month.split("-").map(Number);
  const daysInMonth = new Date(year, mon, 0).getDate();
  const current = today.slice(0, 7);
  const phase = month === current ? "current" : month < current ? "past" : "future";
  const day = phase === "current" ? fromISODate(today).getDate() : phase === "past" ? daysInMonth : 0;

  let paid = 0, pending = 0, loose = 0, income = 0, incomePending = 0;
  for (const t of transactions) {
    if (t.transaction_type === "income") {
      if (t.is_paid) income += t.amount; else incomePending += t.amount;
    } else if (t.transaction_type === "expense") {
      if (t.is_paid) paid += t.amount; else pending += t.amount;
      const fixed = t.is_recurring_occurrence || (t.installment_total ?? 0) > 1 || t.credit_card_id;
      if (t.is_paid && !fixed) loose += t.amount;
    }
  }

  const pacePerDay = day > 0 ? loose / day : 0;
  const daysLeft = phase === "current" ? daysInMonth - day : 0;
  return { phase, paid, pending, pacePerDay, daysLeft, projected: paid + pending + pacePerDay * daysLeft, income, incomePending };
}
