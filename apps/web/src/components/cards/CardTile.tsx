"use client";

import { CardOverview, CreditCard } from "@/lib/cards-api";
import { BRAND_LABELS, plastic } from "@/lib/card-look";
import { useMask } from "@/hooks/useMask";
import { formatDay } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

/** O cartão em si: qual é, quanto tem na fatura e quanto sobra de limite. */
export function CardTile({ card, overview, color, selected, onSelect }: {
  card: CreditCard; overview?: CardOverview; color: string; selected: boolean; onSelect: () => void;
}) {
  const mask = useMask();
  const due = overview?.due_invoice;
  const bill = due ?? overview?.open_invoice;
  const usedPct = card.credit_limit && overview ? Math.min(100, (overview.limit_used / card.credit_limit) * 100) : null;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`Cartão ${card.name}${selected ? ", selecionado" : ""}`}
      style={{ background: plastic(color) }}
      className={`relative w-[82vw] max-w-[320px] flex-shrink-0 snap-center sm:w-auto sm:max-w-[380px] text-left rounded-[16px] p-4 min-h-[164px] flex flex-col text-white overflow-hidden border border-white/10 transition-[box-shadow,transform] ${
        selected ? "ring-2 ring-[var(--accent)] ring-offset-[3px] ring-offset-[var(--background)]" : "hover:-translate-y-0.5"}`}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[14.5px] font-semibold truncate">{card.name}</span>
          <span className="block text-[12px] text-white/75 truncate">
            {[card.holder, card.last4 && `final ${card.last4}`].filter(Boolean).join(" · ") || "Sem número"}
          </span>
        </span>
        {card.brand && card.brand !== "other" && <span className="text-[12px] text-white/75 whitespace-nowrap">{BRAND_LABELS[card.brand]}</span>}
      </span>

      <span className="mt-auto pt-4 block">
        {bill && bill.count > 0 ? (
          <>
            <span className="block text-[12px] text-white/80">
              {due
                ? due.status === "overdue" ? `Venceu em ${formatDay(due.due_date)}` : `Para pagar até ${formatDay(due.due_date)}`
                : `Fatura aberta, fecha em ${formatDay(bill.closing_date)}`}
            </span>
            <span className="block text-[22px] leading-7 font-semibold tabular-nums tracking-[-.02em]">{mask(formatBRL(due ? due.remaining : bill.total))}</span>
          </>
        ) : (
          <span className="block text-[13px] text-white/85">{overview ? "Nenhuma compra na fatura aberta" : "Calculando a fatura"}</span>
        )}
        {usedPct !== null && overview && (
          <>
            <span className="block mt-2.5 h-[5px] rounded-full bg-white/20 overflow-hidden">
              <span className="block h-full rounded-full bg-white" style={{ width: `${usedPct}%` }} />
            </span>
            <span className="block mt-1.5 text-[12px] text-white/80 tabular-nums">{mask(formatBRL(overview.limit_available ?? 0))} de limite livre</span>
          </>
        )}
      </span>
    </button>
  );
}
