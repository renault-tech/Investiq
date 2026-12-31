"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Tags } from "lucide-react";
import { useCategories, useFinanceSummary, useTransactions } from "@/hooks/useFinance";
import { useForecast } from "@/hooks/useForecast";
import { useDashboardLayout, type DashboardCardSpec } from "@/hooks/useDashboardLayout";
import { useFinanceScopeStore } from "@/store/useFinanceScopeStore";
import { useUIStore } from "@/store/useUIStore";
import { addMonths, monthBounds, monthLabel, todayISO } from "@/lib/dates";
import { filterTransactions, type TransactionKind } from "@/lib/transactions";
import { Button } from "@/components/ui/Button";
import { CustomizeBar } from "@/components/ui/CustomizeBar";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { ErrorState } from "@/components/ui/ErrorState";
import { Panel } from "@/components/ui/Panel";
import { SearchField } from "@/components/ui/SearchField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { ExportReportModal } from "@/components/reports/ExportReportModal";
import { AccountsBar } from "./AccountsBar";
import { BudgetRuleCard } from "./BudgetRuleCard";
import { BudgetsSection } from "./BudgetsSection";
import { CardsMiniList } from "./CardsMiniList";
import { CategoryBars } from "./CategoryBars";
import { CategoryManager } from "./CategoryManager";
import { ExportMenu } from "./ExportMenu";
import { MonthStepper } from "./MonthStepper";
import { MonthSummary } from "./MonthSummary";
import { SubscriptionsSection } from "./SubscriptionsSection";
import { TransactionsTable } from "./TransactionsTable";
import { useTransactionDialogs } from "./useTransactionDialogs";

const ForecastChart = dynamic(() => import("./ForecastChart").then((m) => m.ForecastChart), { ssr: false, loading: () => <Skeleton className="h-full" /> });

// Três linhas: o mês, o que vem pela frente, o que se controla.
const CARDS: DashboardCardSpec[] = [
  { id: "summary", label: "Resumo do mês", defaultSpan: 8, minSpan: 4 },
  { id: "categories", label: "Gastos por categoria", defaultSpan: 4, minSpan: 3 },
  { id: "forecast", label: "Saldo dos próximos meses", defaultSpan: 8, minSpan: 6 },
  { id: "rule", label: "Regra 50/30/20", defaultSpan: 4, minSpan: 3 },
  { id: "budgets", label: "Orçamentos", defaultSpan: 4, minSpan: 3 },
  { id: "subscriptions", label: "Contas fixas", defaultSpan: 4, minSpan: 3 },
  { id: "cards", label: "Cartões", defaultSpan: 4, minSpan: 3 },
];

const KINDS: { value: TransactionKind; label: string }[] = [
  { value: "all", label: "Tudo" },
  { value: "expense", label: "Despesas" },
  { value: "income", label: "Receitas" },
  { value: "pending", label: "Em aberto" },
];

const TITLE = "text-[14px] font-semibold";

export function FinancesClient() {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [kind, setKind] = useState<TransactionKind>("all");
  const [categoryId, setCategoryId] = useState("");
  const [search, setSearch] = useState("");
  const [managing, setManaging] = useState(false);
  const [reporting, setReporting] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const { edit, dialogs } = useTransactionDialogs();

  const customize = useUIStore((s) => s.customize);
  const layout = useDashboardLayout("finances", CARDS);
  const holder = useFinanceScopeStore((s) => s.holder);
  const accountId = useFinanceScopeStore((s) => s.activeAccountId);

  const { data: categories = [] } = useCategories();
  const summary = useFinanceSummary(month, accountId, holder || undefined);
  const forecast = useForecast(6, accountId, holder || undefined);
  // O mês inteiro de uma vez: os cards somam tudo e os filtros da lista
  // respondem na hora, sem ir ao servidor a cada letra digitada.
  const [range, before] = useMemo(() => [month, addMonths(month, -1)].map((m) => {
    const { from, to } = monthBounds(m);
    return { date_from: from, date_to: to, account_id: accountId || undefined, holder: holder || undefined };
  }), [month, accountId, holder]);
  const list = useTransactions({ ...range, per_page: 500 });
  const previous = useTransactions({ ...before, per_page: 500 });
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const visible = useMemo(() => filterTransactions(items, { kind, categoryId, search }), [items, kind, categoryId, search]);
  const filtering = kind !== "all" || !!categoryId || !!search;

  const showList = (next: { kind?: TransactionKind; categoryId?: string }) => {
    setKind(next.kind ?? "all");
    setCategoryId(next.categoryId ?? "");
    setSearch("");
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const card = (id: string, delay: number) => ({
    id, delay, customize,
    label: layout.specById[id]?.label ?? id,
    span: layout.spanOf(id),
    minSpan: layout.specById[id]?.minSpan,
    dragged: layout.dragged,
    onDragStart: layout.handleDragStart,
    onDrop: layout.handleDrop,
    onHide: layout.hide,
    onSpanChange: layout.setSpan,
    order: layout.order.indexOf(id),
  });
  const on = (id: string) => !layout.isHidden(id);
  const byCategory = summary.data?.by_category ?? [];

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <MonthStepper month={month} onShift={(d) => setMonth((m) => addMonths(m, d))} />
        <div className="order-last basis-full 2xl:order-none 2xl:basis-0 flex-1 min-w-0"><AccountsBar /></div>
        <div className="flex gap-2 ml-auto">
          <Button variant="secondary" onClick={() => setManaging(true)}><Tags size={15} /> <span className="max-sm:sr-only">Categorias</span></Button>
          <ExportMenu filters={range} filename={`lancamentos-${month}`} onReport={() => setReporting(true)} />
        </div>
      </div>

      {customize && <CustomizeBar hidden={layout.hiddenCards} onRestore={layout.restore} onReset={layout.reset} />}

      <div className="responsive-grid-12 grid gap-4" style={{ gridTemplateColumns: "repeat(12,1fr)" }}>
        {on("summary") && (
          <DashboardCard {...card("summary", 0)} data-tour="month-summary">
            {list.isError ? <ErrorState title="Não foi possível carregar o mês." onRetry={list.refetch} /> : (
              <MonthSummary transactions={items} previous={previous.data?.items ?? []} month={month} isLoading={list.isLoading} onShowPending={() => showList({ kind: "pending" })} />
            )}
          </DashboardCard>
        )}
        {on("categories") && (
          <DashboardCard {...card("categories", 0.03)}>
            <h2 className={`${TITLE} mb-3`}>Gastos por categoria</h2>
            {summary.isLoading ? <Skeleton className="h-44" /> : summary.isError ? <ErrorState title="Não foi possível carregar as categorias." onRetry={summary.refetch} /> : (
              <CategoryBars byCategory={byCategory} selected={categoryId} onSelect={(id) => showList({ kind: id ? "expense" : "all", categoryId: id })} />
            )}
          </DashboardCard>
        )}
        {on("rule") && (
          <DashboardCard {...card("rule", 0.06)}>
            <h2 className={`${TITLE} mb-4`}>Regra 50/30/20</h2>
            {summary.isLoading ? <Skeleton className="h-44" /> : <BudgetRuleCard income={summary.data?.income ?? 0} byCategory={byCategory} onClassify={() => setManaging(true)} />}
          </DashboardCard>
        )}
        {on("forecast") && (
          <DashboardCard {...card("forecast", 0.09)}>
            <h2 className={TITLE}>Saldo dos próximos meses</h2>
            <div className="h-[290px] mt-3">
              {forecast.isError ? <ErrorState title="Não foi possível calcular os próximos meses." onRetry={forecast.refetch} /> : forecast.isLoading ? <Skeleton className="h-full" /> : (
                <ForecastChart months={forecast.data?.months ?? []} negativeFrom={forecast.data?.negative_from ?? null} />
              )}
            </div>
          </DashboardCard>
        )}
        {on("cards") && <DashboardCard {...card("cards", 0.12)}><CardsMiniList holder={holder} /></DashboardCard>}
        {on("subscriptions") && <DashboardCard {...card("subscriptions", 0.15)}><SubscriptionsSection transactions={items} onOpen={edit} /></DashboardCard>}
        {on("budgets") && <DashboardCard {...card("budgets", 0.18)} data-tour="budgets-section"><BudgetsSection categories={categories} /></DashboardCard>}
      </div>

      <div ref={listRef} className="scroll-mt-28">
        <Panel>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <h2 className={`${TITLE} mr-2 whitespace-nowrap`}>Lançamentos de {monthLabel(month)}</h2>
            <SearchField value={search} onChange={setSearch} ariaLabel="Buscar lançamentos" placeholder="Descrição, categoria ou valor" className="flex-1 min-w-[200px] max-w-sm" />
            <div className="max-w-full overflow-x-auto md:ml-auto"><Segmented ariaLabel="Tipo de lançamento" value={kind} onChange={setKind} options={KINDS} /></div>
            <Select
              ariaLabel="Filtrar por categoria"
              size="sm"
              align="end"
              value={categoryId}
              onChange={setCategoryId}
              options={[{ value: "", label: "Todas as categorias" }, ...categories.filter((c) => c.is_active).map((c) => ({ value: c.id, label: c.name }))]}
            />
          </div>
          {list.isError ? <ErrorState title="Não foi possível carregar os lançamentos." onRetry={list.refetch} /> : (
            <TransactionsTable
              transactions={visible}
              isLoading={list.isLoading}
              empty={filtering ? { title: "Nada encontrado com esses filtros", description: "Tente outra palavra ou volte para “Tudo”." } : undefined}
            />
          )}
        </Panel>
      </div>

      {managing && <CategoryManager categories={categories} onClose={() => setManaging(false)} />}
      {reporting && <ExportReportModal month={month} origin="finances" onClose={() => setReporting(false)} />}
      {dialogs}
    </div>
  );
}
