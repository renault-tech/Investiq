"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useCategories, useTransactionPages } from "@/hooks/useFinance";
import { useMask } from "@/hooks/useMask";
import { useFinanceScopeStore } from "@/store/useFinanceScopeStore";
import type { FinanceTransaction, TransactionFilters } from "@/lib/finance-api";
import { addMonths, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { TransactionKind } from "@/lib/transactions";
import { AccountsBar } from "@/components/finances/AccountsBar";
import { ExportMenu } from "@/components/finances/ExportMenu";
import { TransactionsTable } from "@/components/finances/TransactionsTable";
import { useTransactionDialogs } from "@/components/finances/useTransactionDialogs";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Panel } from "@/components/ui/Panel";
import { SearchField } from "@/components/ui/SearchField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { TransactionDetail } from "./TransactionDetail";

type Period = "past" | "upcoming" | "30" | "90" | "year" | "all";

const PERIODS: { value: Period; label: string }[] = [
  { value: "past", label: "Até hoje" },
  { value: "upcoming", label: "Próximos 6 meses" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
  { value: "year", label: "Este ano" },
  { value: "all", label: "Todo o período" },
];

const KINDS: { value: TransactionKind; label: string }[] = [
  { value: "all", label: "Tudo" },
  { value: "expense", label: "Despesas" },
  { value: "income", label: "Receitas" },
  { value: "transfer", label: "Transferências" },
  { value: "pending", label: "Em aberto" },
];

/** As datas vão como dia de calendário, então a consulta não muda a cada
 *  milissegundo e o cache funciona. */
function rangeOf(period: Period): Pick<TransactionFilters, "date_from" | "date_to" | "order"> {
  const today = todayISO();
  const start = (iso: string) => `${iso}T00:00:00Z`;
  const end = (iso: string) => `${iso}T23:59:59Z`;
  const ahead = end(`${addMonths(today.slice(0, 7), 6)}-28`);
  const daysAgo = (n: number) => new Date(Date.parse(start(today)) - n * 86_400_000).toISOString().slice(0, 10);
  if (period === "upcoming") return { date_from: start(today), date_to: ahead, order: "asc" };
  if (period === "all") return { date_to: ahead };
  if (period === "year") return { date_from: start(`${today.slice(0, 4)}-01-01`), date_to: end(`${today.slice(0, 4)}-12-31`) };
  if (period === "past") return { date_to: end(today) };
  return { date_from: start(daysAgo(Number(period))), date_to: end(today) };
}

export function TransactionsClient() {
  const mask = useMask();
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search.trim());
  const [kind, setKind] = useState<TransactionKind>("all");
  const [period, setPeriod] = useState<Period>("past");
  const [categoryId, setCategoryId] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const holder = useFinanceScopeStore((s) => s.holder);
  const accountId = useFinanceScopeStore((s) => s.activeAccountId);
  const { data: categories = [] } = useCategories();
  const { edit, remove, dialogs } = useTransactionDialogs({ onRemoved: (id) => setSelectedId((s) => (s === id ? null : s)) });

  // Uma busca por pausa na digitação, não por letra.
  const [term, setTerm] = useState("");
  useEffect(() => { const t = setTimeout(() => setTerm(query), 250); return () => clearTimeout(t); }, [query]);

  const range = useMemo(() => rangeOf(period), [period]);
  const shared = {
    ...range,
    by: "day" as const,
    category_id: categoryId || undefined,
    transaction_type: kind === "all" || kind === "pending" ? undefined : kind,
    account_id: accountId || undefined,
    holder: holder || undefined,
  };
  const list = useTransactionPages({ ...shared, search: term || undefined, paid: kind === "pending" ? false : undefined, per_page: 100 });
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const first = list.data?.pages[0];
  const selected = items.find((t) => t.id === selectedId);

  const open = (txn: FinanceTransaction) => {
    if (window.matchMedia("(min-width: 1024px)").matches) setSelectedId((id) => (id === txn.id ? null : txn.id));
    else edit(txn);
  };

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <AccountsBar />
      <div className="flex gap-4 items-start">
        <Panel className="flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <SearchField value={search} onChange={setSearch} ariaLabel="Buscar transações" placeholder="Descrição, categoria ou valor" className="flex-1 min-w-[200px] sm:max-w-md" />
            <div className="sm:order-last sm:ml-auto"><ExportMenu filters={{ ...shared }} filename="transacoes" /></div>
            <Select ariaLabel="Período" size="sm" value={period} onChange={(v) => setPeriod(v as Period)} options={PERIODS} />
            <Select
              ariaLabel="Filtrar por categoria" size="sm" value={categoryId} onChange={setCategoryId}
              options={[{ value: "", label: "Todas as categorias" }, ...categories.filter((c) => c.is_active).map((c) => ({ value: c.id, label: c.name }))]}
            />
            <div className="max-w-full overflow-x-auto"><Segmented ariaLabel="Tipo de transação" value={kind} onChange={setKind} options={KINDS} /></div>
          </div>

          {first && first.total > 0 && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 pb-3 text-[13px] text-[var(--text-secondary)] tabular-nums">
              <span>{first.total} {first.total === 1 ? "lançamento" : "lançamentos"}</span>
              {first.income_total > 0 && <span>Entradas <b className="font-semibold text-[var(--accent)]">{mask(formatBRL(first.income_total))}</b></span>}
              {first.expense_total > 0 && <span>Saídas <b className="font-semibold text-[var(--text-primary)]">{mask(formatBRL(first.expense_total))}</b></span>}
            </div>
          )}

          {list.isError ? <ErrorState title="Não foi possível carregar as transações." onRetry={list.refetch} /> : (
            <TransactionsTable
              key={range.order ?? "desc"}
              defaultDir={range.order ?? "desc"}
              transactions={items}
              isLoading={list.isLoading}
              onRowClick={open}
              selectedId={selectedId}
              empty={{ title: term || kind !== "all" || categoryId ? "Nada encontrado com esses filtros" : "Nenhuma transação ainda", description: "Mude o período ou lance uma receita ou despesa." }}
            />
          )}
          {list.hasNextPage && (
            <div className="flex justify-center pt-4">
              <Button variant="secondary" loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>Carregar mais</Button>
            </div>
          )}
        </Panel>
        {selected && <TransactionDetail txn={selected} onClose={() => setSelectedId(null)} onEdit={() => edit(selected)} onRemove={() => remove(selected)} />}
      </div>
      {dialogs}
    </div>
  );
}
