"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { monthLabel, todayISO } from "@/lib/dates";

const ARROW = "w-9 h-9 flex items-center justify-center rounded-[9px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors";

/** Passar de mês. Fora do mês corrente, clicar no nome volta para hoje. */
export function MonthStepper({ month, onShift }: { month: string; onShift: (delta: number) => void }) {
  const current = todayISO().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const [cy, cm] = current.split("-").map(Number);
  const label = monthLabel(month);
  return (
    <div className="inline-flex items-center h-10 rounded-[11px] border border-[var(--border)] bg-[var(--card)] flex-shrink-0">
      <button onClick={() => onShift(-1)} aria-label="Mês anterior" className={ARROW}><ChevronLeft size={17} /></button>
      <button
        onClick={() => onShift((cy - y) * 12 + (cm - m))}
        disabled={month === current}
        title={month === current ? undefined : "Voltar para o mês atual"}
        className="min-w-[124px] px-1 h-9 text-[14px] font-medium text-center rounded-[9px] enabled:hover:bg-[var(--surface-3)]"
      >
        {label.charAt(0).toUpperCase() + label.slice(1)}
      </button>
      <button onClick={() => onShift(1)} aria-label="Próximo mês" className={ARROW}><ChevronRight size={17} /></button>
    </div>
  );
}
