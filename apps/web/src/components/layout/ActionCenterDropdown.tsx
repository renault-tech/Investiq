"use client";

import { useState } from "react";
import { Popover } from "radix-ui";
import Link from "next/link";
import { AlertCircle, Clock, FileWarning, ListTodo, Tag } from "lucide-react";
import { useActionCenter } from "@/hooks/useActions";
import { formatBRLExact } from "@/components/charts/chartTheme";
import { useMask } from "@/hooks/useMask";
import { ActionKind } from "@/lib/actions-api";
import { TOPBAR_BUTTON } from "./topbar-button";

const KIND_ICON: Record<ActionKind, typeof Clock> = {
  bill_overdue: AlertCircle,
  bill_due: Clock,
  invoice_review: FileWarning,
  invoice_uncategorized: Tag,
};
const KIND_COLOR: Record<ActionKind, string> = {
  bill_overdue: "var(--danger)",
  bill_due: "var(--warning)",
  invoice_review: "var(--accent-2)",
  invoice_uncategorized: "var(--text-muted)",
};

/** Central de Ações — inbox único de pendências, priorizado por urgência e
 * prazo (o backend já ordena; aqui só renderiza).
 *
 * Complementa o NotificationsDropdown, não repete: notificação é evento que
 * já aconteceu (alerta de preço disparou, orçamento estourou); isto é "o que
 * falta você fazer". Vencimento de conta vive só aqui — o worker que
 * mandava isso para o sino foi removido justamente para os dois ícones
 * vizinhos não anunciarem a mesma conta.
 *
 * Valores em formatBRLExact, não no compacto: aqui o número é o que decide
 * o que pagar primeiro, e "R$ 1 mil" no lugar de R$ 1.240,50 esconde
 * justamente a informação que o usuário veio buscar. */
export function ActionCenterDropdown() {
  const [open, setOpen] = useState(false);
  const { data, isError } = useActionCenter();
  const mask = useMask();

  const count = data?.items.length ?? 0;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          className={`relative ${TOPBAR_BUTTON} ${open ? "bg-[var(--surface-2)] text-[var(--text-primary)]" : ""}`}
          aria-label={`Central de ações${count > 0 ? ` (${count} pendências)` : ""}`}
          title="Contas e faturas a resolver"
        >
          <ListTodo size={18} />
          {count > 0 && (
            <span
              data-badge
              className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full text-[11px] leading-none font-semibold flex items-center justify-center tabular-nums bg-[var(--accent)] text-[var(--on-accent)]"
            >
              {count > 9 ? "9+" : count}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          data-panel="actions"
          align="end"
          sideOffset={8}
          collisionPadding={10}
          className="glass-pop animate-pop z-[80] w-[380px] max-w-[calc(100vw-20px)] max-h-[min(520px,var(--radix-popover-content-available-height))] rounded-[16px] flex flex-col outline-none"
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border)]">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">A resolver</h3>
            {data && data.total_amount > 0 && (
              <span className="text-[13px] tabular-nums text-[var(--text-secondary)] shrink-0">
                {mask(formatBRLExact(data.total_amount))} pendente
              </span>
            )}
          </div>
          <div className="overflow-y-auto flex-1">
            {isError ? (
              <p className="p-6 text-center text-sm text-[var(--text-muted)]">Não foi possível carregar.</p>
            ) : !data || data.items.length === 0 ? (
              <p className="p-6 text-center text-sm text-[var(--text-muted)]">Tudo em dia. Nenhuma conta ou fatura pendente.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {data.items.map((item) => {
                  const Icon = KIND_ICON[item.kind] ?? Clock;
                  return (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        onClick={() => setOpen(false)}
                        className="flex gap-3 px-4 py-3 hover:bg-[var(--surface-2)] transition-colors"
                      >
                        <Icon size={17} className="mt-0.5 shrink-0" style={{ color: KIND_COLOR[item.kind] }} />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">{item.title}</p>
                          <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">{item.description}</p>
                        </div>
                        {item.amount !== null && (
                          <span className="text-[13.5px] tabular-nums text-[var(--text-primary)] shrink-0">
                            {mask(formatBRLExact(item.amount))}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
