"use client";

import Link from "next/link";
import { CreditCard as CardIcon } from "lucide-react";
import { useCards, useCardsOverview } from "@/hooks/useCards";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useMask } from "@/hooks/useMask";
import { cardColor, plastic } from "@/lib/card-look";
import { formatDay } from "@/lib/dates";
import { matchesHolder } from "@/lib/holders";
import { formatBRL } from "@/lib/money";

/** Cartões do titular escolhido, em lista curta: o que falta pagar (ou a fatura
 *  aberta) e quanto do limite está em uso. */
export function CardsMiniList({ holder = "" }: { holder?: string }) {
  const { data: all = [], isLoading } = useCards();
  const { data: overview = [] } = useCardsOverview();
  const mask = useMask();
  const cards = all.filter((c) => c.is_active && matchesHolder(c.holder, holder));

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-[14px] font-semibold">Cartões</h2>
        <Link href="/finances/cards" className="text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] py-1">Ver faturas</Link>
      </div>
      {isLoading ? (
        <Skeleton className="h-24" />
      ) : cards.length === 0 ? (
        <EmptyState size="sm" icon={CardIcon} title="Nenhum cartão cadastrado" />
      ) : (
        <ul className="flex flex-col gap-1 -mx-2">
          {cards.slice(0, 4).map((c) => {
            const info = overview.find((o) => o.card_id === c.id);
            const due = info?.due_invoice;
            const pct = info && c.credit_limit ? Math.min(100, (info.limit_used / c.credit_limit) * 100) : null;
            return (
              <li key={c.id}>
                <Link href={`/finances/cards?card=${c.id}`} className="block rounded-[10px] px-2 py-2 hover:bg-[var(--surface-2)]">
                  <span className="flex items-center gap-3">
                    <span className="w-9 h-6 rounded-[5px] flex-shrink-0 border border-white/15" style={{ background: plastic(cardColor(c, all.indexOf(c))) }} aria-hidden />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-medium truncate">{c.name}</span>
                      <span className={`block text-[12px] ${due?.status === "overdue" ? "text-[var(--danger)]" : "text-[var(--text-muted)]"}`}>
                        {!info ? "" : due
                          ? `${due.status === "overdue" ? "venceu" : "vence"} em ${formatDay(due.due_date)}`
                          : `aberta, fecha em ${formatDay(info.open_invoice.closing_date)}`}
                      </span>
                    </span>
                    <span className="text-[13px] font-semibold tabular-nums">{info ? mask(formatBRL(due ? due.remaining : info.open_invoice.total)) : ""}</span>
                  </span>
                  {pct !== null && (
                    <span className="block h-1 rounded-full bg-[var(--surface-3)] overflow-hidden mt-2" title={`${Math.round(pct)}% do limite em uso`}>
                      <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: pct > 85 ? "var(--danger)" : "var(--accent)" }} />
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
