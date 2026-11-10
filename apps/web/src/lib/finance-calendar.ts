/** Grade do calendário financeiro: lançamentos do mês agrupados pelo dia do
 * vencimento. Fora do componente para poder ser testada direto. */
import type { FinanceTransaction } from "@/lib/finance-api";

export interface CalendarDay {
  /** "YYYY-MM-DD" */
  date: string;
  day: number;
  inMonth: boolean;
  items: FinanceTransaction[];
  income: number;
  expense: number;
  /** Quanto ainda falta confirmar no dia (pendente), por tipo. */
  pendingIncome: number;
  pendingExpense: number;
}

function iso(year: number, monthIndex: number, day: number): string {
  // Date normaliza dia 0 / 32 para o mês vizinho — é o que preenche as pontas da grade.
  const d = new Date(Date.UTC(year, monthIndex, day));
  return d.toISOString().slice(0, 10);
}

/** Semanas (domingo a sábado) que cobrem `month` ("YYYY-MM"), com os dias dos
 * meses vizinhos preenchendo a primeira e a última linha. O dia de um
 * lançamento é o do VENCIMENTO (os 10 primeiros caracteres do ISO, o mesmo
 * critério do resto do app — nunca `new Date()` local, que desloca um
 * vencimento às 00:00 UTC para o dia anterior no Brasil). */
export function buildCalendar(month: string, transactions: FinanceTransaction[]): CalendarDay[][] {
  const [year, mon] = month.split("-").map(Number);
  const monthIndex = mon - 1;
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

  const byDate = new Map<string, FinanceTransaction[]>();
  for (const txn of transactions) {
    const key = txn.due_date.slice(0, 10);
    const list = byDate.get(key);
    if (list) list.push(txn);
    else byDate.set(key, [txn]);
  }

  const days: CalendarDay[] = [];
  for (let i = 0; i < cells; i++) {
    const dayOfMonth = i - firstWeekday + 1;
    const date = iso(year, monthIndex, dayOfMonth);
    const items = (byDate.get(date) ?? []).slice().sort((a, b) => Number(b.amount) - Number(a.amount));
    let income = 0, expense = 0, pendingIncome = 0, pendingExpense = 0;
    for (const t of items) {
      const amount = Number(t.amount);
      if (!Number.isFinite(amount)) continue;
      // Transferência anda entre contas do próprio usuário: aparece no dia,
      // mas não é entrada nem saída.
      if (t.transaction_type === "income") {
        income += amount;
        if (!t.is_paid) pendingIncome += amount;
      } else if (t.transaction_type === "expense") {
        expense += amount;
        if (!t.is_paid) pendingExpense += amount;
      }
    }
    days.push({
      date, day: Number(date.slice(8, 10)), inMonth: date.slice(0, 7) === month,
      items, income, expense, pendingIncome, pendingExpense,
    });
  }

  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return weeks;
}

export interface CalendarTotals {
  toReceive: number;
  toPay: number;
  received: number;
  paid: number;
  overdue: number;
  overdueCount: number;
}

/** Totais do mês exibido. "Atrasado" = despesa pendente com vencimento antes de `today`. */
export function calendarTotals(weeks: CalendarDay[][], today: string): CalendarTotals {
  const totals: CalendarTotals = { toReceive: 0, toPay: 0, received: 0, paid: 0, overdue: 0, overdueCount: 0 };
  for (const day of weeks.flat()) {
    if (!day.inMonth) continue;
    totals.toReceive += day.pendingIncome;
    totals.toPay += day.pendingExpense;
    totals.received += day.income - day.pendingIncome;
    totals.paid += day.expense - day.pendingExpense;
    if (day.date < today) {
      for (const t of day.items) {
        if (t.transaction_type === "expense" && !t.is_paid) {
          totals.overdue += Number(t.amount);
          totals.overdueCount += 1;
        }
      }
    }
  }
  return totals;
}
