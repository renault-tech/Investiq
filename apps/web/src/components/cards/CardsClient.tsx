"use client";

import { useHolderScope } from "@/store/useFinanceScopeStore";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CreditCard as CardIcon, Plus } from "lucide-react";
import { useBill, useCards, useCardsOverview, useDeleteCard } from "@/hooks/useCards";
import { useMask } from "@/hooks/useMask";
import { Bill, CardOverview, CreditCard } from "@/lib/cards-api";
import { cardColor } from "@/lib/card-look";
import { formatDay, monthLabel } from "@/lib/dates";
import { matchesHolder } from "@/lib/holders";
import { formatBRL } from "@/lib/money";
import { displayName } from "@/lib/transactions";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { ErrorState } from "@/components/ui/ErrorState";
import { Panel } from "@/components/ui/Panel";
import { Skeleton } from "@/components/ui/Skeleton";
import { HolderFilter } from "@/components/finances/HolderSelect";
import { BillPanel } from "./BillPanel";
import { CardModal } from "./CardModal";
import { CardTile } from "./CardTile";
import { ImportInvoiceModal } from "./ImportInvoiceModal";
import { PayBillModal } from "./PayBillModal";
import { ReviewInvoiceModal } from "./ReviewInvoiceModal";

type Dialog =
  | { kind: "card"; card?: CreditCard }
  | { kind: "delete" }
  | { kind: "import" }
  | { kind: "pay"; bill: Bill }
  | { kind: "review"; invoiceId: string };

/** Números que valem para todos os cartões à vista, numa linha só. */
function Totals({ cards, overview }: { cards: CreditCard[]; overview: Map<string, CardOverview> }) {
  const mask = useMask();
  const list = cards.map((c) => ({ card: c, info: overview.get(c.id) })).filter((x): x is { card: CreditCard; info: CardOverview } => !!x.info);
  const dueList = list.filter((x) => x.info.due_invoice);
  const due = dueList.reduce((s, x) => s + (x.info.due_invoice?.remaining ?? 0), 0);
  const next = dueList.map((x) => x.info.due_invoice as Bill).sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  const open = list.reduce((s, x) => s + x.info.open_invoice.total, 0);
  const limited = list.filter((x) => x.card.credit_limit);
  const limit = limited.reduce((s, x) => s + (x.card.credit_limit ?? 0), 0);
  const free = limited.reduce((s, x) => s + (x.info.limit_available ?? 0), 0);

  const stat = (label: string, value: string, hint: string, tone?: string) => (
    <div className="min-w-0">
      <dt className="text-[12.5px] text-[var(--text-secondary)]">{label}</dt>
      <dd className="text-[20px] leading-7 font-semibold tabular-nums tracking-[-.02em]" style={{ color: tone }}>{mask(value)}</dd>
      <dd className="text-[12.5px] text-[var(--text-muted)]">{hint}</dd>
    </div>
  );

  return (
    <dl className="grid grid-cols-2 sm:flex sm:flex-wrap gap-x-10 gap-y-4">
      {stat("Para pagar", formatBRL(due), next ? `${next.status === "overdue" ? "A mais antiga venceu" : "Próxima vence"} em ${formatDay(next.due_date)}` : "Nenhuma fatura fechada", next?.status === "overdue" ? "var(--danger)" : undefined)}
      {stat("Faturas abertas", formatBRL(open), "Ainda recebendo compras")}
      {limit > 0 && stat("Limite livre", formatBRL(free), `de ${mask(formatBRL(limit))}`)}
    </dl>
  );
}

/** Limite do cartão dividido no que está nesta fatura, no resto já
 *  comprometido (parcelas) e no que sobra. */
function LimitPanel({ card, overview }: { card: CreditCard; overview: CardOverview }) {
  const mask = useMask();
  const nowUsed = Math.min(overview.limit_used, (overview.due_invoice?.remaining ?? 0) + (overview.open_invoice.month === overview.due_invoice?.month ? 0 : overview.open_invoice.remaining));
  const later = Math.max(0, overview.limit_used - nowUsed);
  const limit = card.credit_limit;
  const rows = [
    { label: "Nas faturas de agora", value: nowUsed, color: "var(--accent)" },
    { label: "Parcelas dos próximos meses", value: later, color: "color-mix(in srgb, var(--accent) 45%, transparent)" },
  ];
  return (
    <Panel title="Limite" aside={limit ? mask(formatBRL(limit)) : undefined}>
      {limit ? (
        <>
          <div className="flex gap-[2px] h-2.5 rounded-full overflow-hidden bg-[var(--surface-3)]" role="img" aria-label={`${Math.round((overview.limit_used / limit) * 100)}% do limite em uso`}>
            {rows.map((r) => r.value > 0 && <span key={r.label} style={{ width: `${Math.min(100, (r.value / limit) * 100)}%`, background: r.color }} />)}
          </div>
          <dl className="mt-3.5 flex flex-col gap-2 text-[13px]">
            {rows.map((r) => (
              <div key={r.label} className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: r.color }} aria-hidden />
                <dt className="flex-1 text-[var(--text-secondary)]">{r.label}</dt>
                <dd className="tabular-nums">{mask(formatBRL(r.value))}</dd>
              </div>
            ))}
            <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)]">
              <dt className="flex-1 font-medium">Livre para usar</dt>
              <dd className="tabular-nums font-semibold">{mask(formatBRL(overview.limit_available ?? 0))}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p className="text-[13px] text-[var(--text-secondary)]">Informe o limite no cadastro do cartão para acompanhar quanto ainda dá para gastar.</p>
      )}
      <p className="mt-4 pt-3.5 border-t border-[var(--border)] text-[13px] text-[var(--text-secondary)]">
        {card.closing_day
          ? <>Melhor dia de compra: <span className="font-medium text-[var(--text-primary)]">dia {overview.best_purchase_day}</span>. A partir dele a compra só vence na fatura seguinte.</>
          : "Sem o dia de fechamento, usamos uma estimativa para decidir a fatura de cada compra."}
      </p>
    </Panel>
  );
}

function CategoryPanel({ cardId, month }: { cardId: string; month: string }) {
  const mask = useMask();
  const { data: bill } = useBill(cardId, month);
  const rows = (bill?.by_category ?? []).filter((c) => c.amount > 0);
  if (rows.length === 0) return null;
  const max = rows[0].amount;
  const subscriptions = (bill?.entries ?? []).filter((t) => t.is_recurring_occurrence && t.transaction_type === "expense");
  return (
    <>
      <Panel title="Por categoria" aside={monthLabel(month)}>
        <ul className="flex flex-col gap-3">
          {rows.slice(0, 7).map((c) => (
            <li key={c.category_id ?? "none"}>
              <div className="flex justify-between gap-3 text-[13px]">
                <span className="truncate">{c.category}</span>
                <span className="tabular-nums">{mask(formatBRL(c.amount))}</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-[var(--surface-3)] overflow-hidden" aria-hidden>
                <div className="h-full rounded-full" style={{ width: `${(c.amount / max) * 100}%`, background: c.color ?? "var(--border-strong)" }} />
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      {subscriptions.length > 0 && (
        <Panel title="Assinaturas neste cartão" aside={<span className="tabular-nums">{mask(formatBRL(subscriptions.reduce((s, t) => s + t.amount, 0)))}</span>}>
          <ul className="flex flex-col divide-y divide-[var(--border)] -my-2">
            {subscriptions.map((t) => (
              <li key={t.id} className="flex justify-between gap-3 py-2 text-[13px]">
                <span className="truncate">{displayName(t)}</span>
                <span className="tabular-nums">{mask(formatBRL(t.amount))}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

export function CardsClient() {
  const router = useRouter();
  // O endereço guarda cartão, mês e conferência: a Central de Ações leva direto
  // ao ponto, e voltar/atualizar a página não perde o lugar.
  const params = useSearchParams();
  const { data: allCards = [], isLoading, isError, refetch } = useCards();
  const { data: overviewList } = useCardsOverview();
  const [holder, setHolder] = useHolderScope();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const remove = useDeleteCard();

  const overview = useMemo(() => new Map((overviewList ?? []).map((o) => [o.card_id, o])), [overviewList]);
  const cards = allCards.filter((c) => c.is_active && matchesHolder(c.holder, holder));
  const card = cards.find((c) => c.id === params.get("card")) ?? cards[0];
  const info = card && overview.get(card.id);
  const month = params.get("month") ?? info?.due_invoice?.month ?? info?.open_month ?? "";
  const reviewing = params.get("review");

  const go = (next: { card?: string; month?: string }) => {
    const query = new URLSearchParams();
    const id = next.card ?? card?.id;
    if (id) query.set("card", id);
    if (next.month) query.set("month", next.month);
    router.replace(`/finances/cards?${query}`, { scroll: false });
  };
  const close = () => setDialog(null);

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        {cards.length > 0 ? <Totals cards={cards} overview={overview} /> : <span />}
        <div className="flex items-center gap-2">
          <HolderFilter value={holder} onChange={setHolder} />
          {allCards.length > 0 && <Button variant="secondary" onClick={() => setDialog({ kind: "card" })}><Plus size={16} /> Novo cartão</Button>}
        </div>
      </div>

      {isError ? (
        <ErrorState title="Não foi possível carregar os cartões." onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid gap-4 sm:grid-cols-[repeat(auto-fill,minmax(270px,1fr))]">{[0, 1].map((i) => <Skeleton key={i} className="h-[164px] rounded-[16px]" />)}</div>
      ) : allCards.length === 0 ? (
        <Panel className="py-14">
          <div className="mx-auto max-w-[52ch] flex flex-col items-center text-center">
            <CardIcon size={26} className="text-[var(--text-secondary)]" aria-hidden />
            <h2 className="mt-3 text-[18px] font-semibold tracking-[-.01em]">Cadastre seu primeiro cartão</h2>
            <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
              Com o dia de fechamento e o limite, cada compra cai na fatura certa e você vê quanto já está comprometido nos próximos meses.
            </p>
            <Button className="mt-5" onClick={() => setDialog({ kind: "card" })}><Plus size={16} /> Novo cartão</Button>
          </div>
        </Panel>
      ) : cards.length === 0 ? (
        <Panel><p className="py-8 text-center text-[14px] text-[var(--text-secondary)]">Nenhum cartão deste titular.</p></Panel>
      ) : (
        <>
          <div className="flex gap-3 overflow-x-auto snap-x -mx-4 px-4 py-1.5 -my-1.5 [scrollbar-width:none] sm:grid sm:gap-4 sm:mx-0 sm:px-0 sm:overflow-visible sm:grid-cols-[repeat(auto-fill,minmax(270px,1fr))]">
            {cards.map((c) => (
              <CardTile
                key={c.id}
                card={c}
                overview={overview.get(c.id)}
                color={cardColor(c, allCards.indexOf(c))}
                selected={c.id === card.id}
                onSelect={() => go({ card: c.id })}
              />
            ))}
          </div>

          {info ? (
            <div className="grid gap-5 items-start xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
              <BillPanel
                key={card.id}
                card={card}
                overview={info}
                month={month}
                onMonth={(m) => go({ month: m })}
                onPay={(bill) => setDialog({ kind: "pay", bill })}
                onImport={() => setDialog({ kind: "import" })}
                onReview={(invoiceId) => setDialog({ kind: "review", invoiceId })}
                onEditCard={() => setDialog({ kind: "card", card })}
                onDeleteCard={() => setDialog({ kind: "delete" })}
              />
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-1">
                <LimitPanel card={card} overview={info} />
                <CategoryPanel cardId={card.id} month={month} />
              </div>
            </div>
          ) : (
            <Skeleton className="h-[480px] rounded-[16px]" />
          )}
        </>
      )}

      {dialog?.kind === "card" && <CardModal card={dialog.card} onClose={close} />}
      {dialog?.kind === "pay" && card && <PayBillModal card={card} bill={dialog.bill} onClose={close} />}
      {dialog?.kind === "import" && card && (
        <ImportInvoiceModal card={card} month={month} onClose={close} onReady={(invoice) => setDialog({ kind: "review", invoiceId: invoice.id })} />
      )}
      {(dialog?.kind === "review" || reviewing) && (
        <ReviewInvoiceModal
          invoiceId={dialog?.kind === "review" ? dialog.invoiceId : (reviewing as string)}
          onClose={() => { close(); if (reviewing) go({}); }}
        />
      )}
      {dialog?.kind === "delete" && card && (
        <ConfirmModal
          title="Remover cartão"
          message={<>Remover <span className="font-medium text-[var(--text-primary)]">{card.name}</span>? As compras continuam nas suas transações, só deixam de pertencer a um cartão. As faturas e os arquivos importados são apagados.</>}
          confirmLabel="Remover"
          isPending={remove.isPending}
          onConfirm={() => remove.mutate(card.id, { onSuccess: () => { close(); router.replace("/finances/cards"); } })}
          onClose={close}
        />
      )}
    </div>
  );
}
