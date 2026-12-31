"use client";

import Link from "next/link";
import { Check, TriangleAlert } from "lucide-react";
import type { Analytics } from "@/lib/analytics-api";
import { buildInsights } from "@/lib/insights";
import { formatDecimal } from "@/lib/number-format";
import { useMask } from "@/hooks/useMask";

interface Measure { label: string; value: string; target: string; ok: boolean; pct: number }

/** Quatro medidas com a referência ao lado, em vez de uma nota única: um "72 de
 *  100" não diz o que fazer, "2,1 meses, o ideal é 6" diz. */
export function HealthCard({ analytics, cardUsage, topPosition }: {
  analytics?: Analytics;
  /** Fração do limite dos cartões em uso. */
  cardUsage: number | null;
  topPosition: { ticker: string; weight: number } | null;
}) {
  const mask = useMask();
  const percent = (v: number) => `${Math.round(v * 100)}%`;
  const measures: Measure[] = [];

  const runway = analytics?.runway_months;
  if (runway != null) measures.push({ label: "Reserva", value: runway >= 24 ? "mais de 2 anos" : `${formatDecimal(Math.max(0, runway), 1)} meses de gastos`, target: "o ideal é 6 ou mais", ok: runway >= 6, pct: runway / 6 });

  // O mês corrente fica fora: o salário pode ainda não ter entrado.
  const closed = (analytics?.savings_series ?? []).slice(0, -1);
  const income = closed.reduce((s, m) => s + m.income, 0);
  if (income > 0) {
    const rate = (income - closed.reduce((s, m) => s + m.expense, 0)) / income;
    measures.push({ label: "Quanto sobra", value: `${percent(rate)} da renda`, target: "o ideal é 20% ou mais", ok: rate >= 0.2, pct: rate / 0.2 });
  }
  if (cardUsage !== null) measures.push({ label: "Limite dos cartões", value: `${percent(cardUsage)} em uso`, target: "o ideal é até 30%", ok: cardUsage <= 0.3, pct: cardUsage });
  if (topPosition) measures.push({ label: "Maior investimento", value: `${topPosition.ticker}, ${percent(topPosition.weight)}`, target: "o ideal é até 25%", ok: topPosition.weight <= 0.25, pct: topPosition.weight });

  const insights = buildInsights(analytics, undefined).filter((i) => i.key.startsWith("up-") || i.key.startsWith("down-")).slice(0, 2);

  return (
    <div className="h-full flex flex-col">
      <h2 className="text-[14px] font-semibold">Saúde financeira</h2>
      {measures.length === 0 ? (
        <p className="text-[13.5px] text-[var(--text-secondary)] mt-3">Depois do primeiro mês fechado aparecem aqui sua reserva, quanto sobra da renda e o uso dos cartões.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-4">
          {measures.map((m) => (
            <li key={m.label}>
              <div className="flex items-center gap-2 text-[13px]">
                <span className="flex-1 text-[var(--text-secondary)]">{m.label}</span>
                <span className="font-medium tabular-nums">{m.value}</span>
                {m.ok ? <Check size={15} className="text-[var(--accent)]" aria-label="dentro do ideal" /> : <TriangleAlert size={15} className="text-[var(--warning)]" aria-label="fora do ideal" />}
              </div>
              <div className="h-1.5 rounded-full bg-[var(--surface-3)] mt-1.5 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.max(1, Math.min(100, m.pct * 100))}%`, background: m.ok ? "var(--accent)" : "var(--warning)" }} /></div>
              <div className="text-[12.5px] text-[var(--text-muted)] mt-1">{m.target}</div>
            </li>
          ))}
        </ul>
      )}
      {insights.length > 0 && (
        <ul className="mt-auto pt-4 flex flex-col gap-2">
          {insights.map((i) => (
            <li key={i.key} className="border-t border-[var(--border)] pt-2.5 text-[13px] leading-relaxed">
              <Link href={i.href} className="hover:underline underline-offset-2">{i.parts.map((p, n) => (p.money ? <b key={n} className="font-semibold tabular-nums">{mask(p.text)}</b> : <span key={n}>{p.text}</span>))}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
