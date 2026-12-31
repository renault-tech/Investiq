/** Frases curtas tiradas do que o app já calcula. Cada uma traz o número que a
 *  sustenta e a tela onde dá para agir. */
import type { Analytics } from "@/lib/analytics-api";
import type { ActionCenter } from "@/lib/actions-api";

export type InsightTone = "warning" | "positive" | "neutral";

export interface Insight {
  key: string;
  tone: InsightTone;
  /** Partes de texto; as marcadas com `money` passam pela máscara de privacidade. */
  parts: { text: string; money?: boolean }[];
  href: string;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pct = (fraction: number) => `${Math.round(Math.abs(fraction) * 100)}%`;

function monthName(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long" });
}

// Variação pequena ou sobre valor irrisório não é notícia: 300% de aumento
// numa categoria de R$ 12 só faria barulho.
const MIN_CHANGE = 0.2;
const MIN_AMOUNT = 100;

export function buildInsights(analytics: Analytics | undefined, actions: ActionCenter | undefined): Insight[] {
  const out: Insight[] = [];

  const overdue = (actions?.items ?? []).filter((i) => i.kind === "bill_overdue");
  if (overdue.length > 0) {
    const total = overdue.reduce((sum, i) => sum + Number(i.amount ?? 0), 0);
    out.push({
      key: "overdue",
      tone: "warning",
      parts: [
        { text: overdue.length === 1 ? "1 conta vencida sem pagar: " : `${overdue.length} contas vencidas sem pagar somam ` },
        { text: brl(total), money: true },
        { text: "." },
      ],
      href: "/finances/calendario",
    });
  }

  const trends = (analytics?.category_trends ?? []).filter(
    (t) => t.pct_change != null && Math.abs(t.pct_change) >= MIN_CHANGE && Math.max(t.current_amount, t.baseline_median) >= MIN_AMOUNT
  );
  const up = trends.filter((t) => t.direction === "up").sort((a, b) => (b.current_amount - b.baseline_median) - (a.current_amount - a.baseline_median))[0];
  if (up) {
    out.push({
      key: `up-${up.category_name}`,
      tone: "warning",
      parts: [
        { text: `${up.category_name} está ${pct(up.pct_change as number)} acima do seu normal: ` },
        { text: brl(up.current_amount), money: true },
        { text: " contra " },
        { text: brl(up.baseline_median), money: true },
        { text: " de costume." },
      ],
      href: "/finances/analise",
    });
  }
  const down = trends.filter((t) => t.direction === "down").sort((a, b) => (b.baseline_median - b.current_amount) - (a.baseline_median - a.current_amount))[0];
  if (down) {
    out.push({
      key: `down-${down.category_name}`,
      tone: "positive",
      parts: down.current_amount <= 0 ? [
        { text: `Nada em ${down.category_name} este mês. O costume é ` },
        { text: brl(down.baseline_median), money: true },
        { text: "." },
      ] : [
        { text: `${down.category_name} está ${pct(down.pct_change as number)} abaixo do seu normal: ` },
        { text: brl(down.baseline_median - down.current_amount), money: true },
        { text: " a menos que de costume." },
      ],
      href: "/finances/analise",
    });
  }

  const lastSavings = [...(analytics?.savings_series ?? [])].reverse().find((m) => m.savings_rate != null);
  if (lastSavings && lastSavings.savings_rate != null) {
    const rate = lastSavings.savings_rate;
    out.push({
      key: "savings",
      tone: rate >= 0.2 ? "positive" : rate < 0 ? "warning" : "neutral",
      parts: [
        {
          text: rate < 0
            ? `Em ${monthName(lastSavings.month)} você gastou ${pct(rate)} a mais do que recebeu.`
            : `Em ${monthName(lastSavings.month)} sobrou ${pct(rate)} da sua renda${rate >= 0.2 ? ", acima dos 20% de referência." : "; a referência usual é 20%."}`,
        },
      ],
      href: "/finances/analise",
    });
  }

  const runway = analytics?.runway_months;
  if (runway != null && Number.isFinite(runway) && runway > 0) {
    out.push({
      key: "runway",
      tone: runway < 3 ? "warning" : runway >= 6 ? "positive" : "neutral",
      parts: [
        {
          text: `Seu saldo em conta cobre ${runway.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${runway === 1 ? "mês" : "meses"} de gastos${runway < 3 ? ". O mínimo recomendado são 3." : runway >= 6 ? ", o tamanho de uma reserva de emergência." : ". Uma reserva completa cobre 6."}`,
        },
      ],
      href: "/goals",
    });
  }

  return out;
}
