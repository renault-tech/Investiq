"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useShallow } from "zustand/react/shallow";
import { ArrowLeftRight, Landmark, LineChart, Target } from "lucide-react";
import { getPortfolioPerformance, getPortfolioSummary, listPortfolios, type PerformancePeriod, type PortfolioSummary } from "@/lib/portfolio-api";
import { ACCOUNT_TYPE_LABELS } from "@/lib/accounts-api";
import { accountColor } from "@/lib/card-look";
import { formatDay, relativeDay, todayISO } from "@/lib/dates";
import { matchesHolder } from "@/lib/holders";
import { formatBRL } from "@/lib/money";
import { mergeSeries, periodGain } from "@/lib/net-worth";
import { formatPercent } from "@/lib/number-format";
import { useAccounts } from "@/hooks/useAccounts";
import { useAnalytics } from "@/hooks/useAnalytics";
import { useCards, useCardsOverview } from "@/hooks/useCards";
import { useDashboardLayout, type DashboardCardSpec } from "@/hooks/useDashboardLayout";
import { useTransactions } from "@/hooks/useFinance";
import { useGoals } from "@/hooks/useGoals";
import { useMask } from "@/hooks/useMask";
import { useUIStore, type Period } from "@/store/useUIStore";
import { useHolderScope } from "@/store/useFinanceScopeStore";
import { assetTypeLabel } from "@/components/charts/chartTheme";
import { DonutBreakdown } from "@/components/charts/DonutBreakdown";
import { CardsMiniList } from "@/components/finances/CardsMiniList";
import { HolderFilter } from "@/components/finances/HolderSelect";
import { OnboardingChecklist } from "@/components/onboarding/OnboardingChecklist";
import { CustomizeBar } from "@/components/ui/CustomizeBar";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { HealthCard } from "./HealthCard";
import { UpcomingCard } from "./UpcomingCard";

const chartLoading = () => <Skeleton className="h-full" />;
const WorthChart = dynamic(() => import("./WorthChart").then((m) => m.WorthChart), { ssr: false, loading: chartLoading });
const IncomeExpenseChart = dynamic(() => import("@/components/finances/IncomeExpenseChart").then((m) => m.IncomeExpenseChart), { ssr: false, loading: chartLoading });

const PERIOD_MAP: Record<Period, PerformancePeriod> = { "1M": "1m", "6M": "6m", "1A": "1y", Tudo: "max" };
const PERIOD_TEXT: Record<Period, string> = { "1M": "no último mês", "6M": "em 6 meses", "1A": "em 1 ano", Tudo: "desde o começo" };

const CARDS: DashboardCardSpec[] = [
  { id: "net", label: "Patrimônio", defaultSpan: 8, minSpan: 6 },
  { id: "next", label: "Próximas contas", defaultSpan: 4, minSpan: 3 },
  { id: "flow", label: "Receitas e despesas", defaultSpan: 8, minSpan: 4 },
  { id: "health", label: "Saúde financeira", defaultSpan: 4, minSpan: 3 },
  { id: "wallets", label: "Contas e carteiras", defaultSpan: 4, minSpan: 3 },
  { id: "tx", label: "Últimos lançamentos", defaultSpan: 4, minSpan: 3 },
  { id: "bill", label: "Cartões", defaultSpan: 4, minSpan: 3 },
  { id: "alloc", label: "Alocação", defaultSpan: 6, minSpan: 3 },
  { id: "goals", label: "Metas", defaultSpan: 6, minSpan: 3 },
];
// Classes cujo preço oscila com o mercado; renda fixa e caixa ficam de fora.
const RISK_TYPES = new Set(["stock", "stock_br", "stock_us", "fii", "reit", "etf", "crypto", "commodity"]);

const TITLE = "text-[14px] font-semibold";
const LINK = "text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] py-1";
const ROW = "flex items-center gap-3 -mx-2 px-2 py-2 rounded-[10px] hover:bg-[var(--surface-2)]";

export function OverviewClient() {
  const { period, customize } = useUIStore(useShallow((s) => ({ period: s.period, customize: s.customize })));
  const mask = useMask();
  const money = (v: number) => mask(formatBRL(v));
  const [holder, setHolder] = useHolderScope();
  const layout = useDashboardLayout("overview", CARDS);

  const { data: allAccounts = [], isLoading: accountsLoading } = useAccounts();
  const { data: allPortfolios = [], isLoading: portfoliosLoading } = useQuery({ queryKey: ["portfolios"], queryFn: listPortfolios, staleTime: 30_000 });
  const { data: allCards = [] } = useCards();
  const { data: cardsInfo = [], isLoading: cardsLoading } = useCardsOverview();
  const { data: goals = [] } = useGoals();
  const { data: recent, isLoading: recentLoading } = useTransactions({ per_page: 7, date_to: todayISO(), holder: holder || undefined });
  const { data: analytics, isLoading: analyticsLoading } = useAnalytics(6, undefined, holder || undefined);

  const accounts = allAccounts.filter((a) => a.is_active && matchesHolder(a.holder, holder));
  const portfolios = allPortfolios.filter((p) => matchesHolder(p.holder, holder));
  const cards = allCards.filter((c) => c.is_active && matchesHolder(c.holder, holder));

  const summaryQueries = useQueries({ queries: portfolios.map((p) => ({ queryKey: ["portfolio-summary", p.id], queryFn: () => getPortfolioSummary(p.id), staleTime: 20_000 })) });
  const seriesQueries = useQueries({ queries: portfolios.map((p) => ({ queryKey: ["portfolio-performance", p.id, PERIOD_MAP[period]], queryFn: () => getPortfolioPerformance(p.id, PERIOD_MAP[period]), staleTime: 60_000 })) });
  const summaries = summaryQueries.map((q) => q.data).filter((d): d is PortfolioSummary => !!d);
  const series = mergeSeries(seriesQueries.map((q) => q.data ?? []));
  const gain = periodGain(series);

  const loading = accountsLoading || portfoliosLoading || cardsLoading || summaryQueries.some((q) => q.isLoading);
  const inAccounts = accounts.filter((a) => a.include_in_total).reduce((s, a) => s + a.balance, 0);
  const positions = summaries.flatMap((s) => s.positions.map((p) => ({ ticker: p.ticker, type: p.asset_type, value: Number(p.market_value_brl) })));
  const invested = positions.reduce((s, p) => s + p.value, 0);
  // O que se deve no cartão: faturas fechadas sem pagar mais a que está aberta.
  // Parcela futura fica de fora, como qualquer conta que ainda vai vencer.
  const cardInfo = cards.map((c) => ({ card: c, info: cardsInfo.find((o) => o.card_id === c.id) }));
  const owed = cardInfo.reduce((s, { info }) => s + (info?.due_invoice?.remaining ?? 0) + (info?.open_invoice.total ?? 0), 0);
  const limit = cardInfo.reduce((s, { card }) => s + (card.credit_limit ?? 0), 0);
  const used = cardInfo.reduce((s, { card, info }) => s + (card.credit_limit ? info?.limit_used ?? 0 : 0), 0);

  const { allocation, byAsset } = useMemo(() => {
    const group = (key: (p: (typeof positions)[number]) => string) => {
      const map = new Map<string, number>();
      for (const p of positions) map.set(key(p), (map.get(key(p)) ?? 0) + p.value);
      return [...map].map(([name, value]) => ({ name, value, weight: invested > 0 ? value / invested : 0 })).sort((a, b) => b.value - a.value);
    };
    return { allocation: group((p) => assetTypeLabel(p.type)), byAsset: group((p) => p.ticker) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invested, positions.length]);
  const atRisk = positions.filter((p) => RISK_TYPES.has(p.type)).reduce((s, p) => s + p.value, 0);

  const flow = analytics?.savings_series ?? [];
  const hasFlow = flow.some((m) => m.income > 0 || m.expense > 0);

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

  const part = (label: string, value: number, color: string, href: string) => (
    <Link href={href} className="group min-w-0">
      <span className="flex items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"><i className="w-2 h-2 rounded-[3px]" style={{ background: color }} aria-hidden />{label}</span>
      <span className="block text-[15px] font-semibold tabular-nums mt-0.5">{loading ? <Skeleton className="h-5 w-24" /> : money(value)}</span>
    </Link>
  );

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <OnboardingChecklist />
      <div className="empty:hidden"><HolderFilter value={holder} onChange={setHolder} /></div>
      {customize && <CustomizeBar hidden={layout.hiddenCards} onRestore={layout.restore} onReset={layout.reset} />}

      <div className="responsive-grid-12 grid gap-4" style={{ gridTemplateColumns: "repeat(12,1fr)" }}>
        {on("net") && (
          <DashboardCard {...card("net", 0)}>
            <div className="h-full flex flex-col">
              <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
                <div>
                  <h2 className="text-[13px] text-[var(--text-secondary)]">Patrimônio</h2>
                  {loading ? <Skeleton className="h-11 w-56 mt-1" /> : (
                    <p className="text-[clamp(28px,2.6vw,42px)] leading-[1.15] font-semibold tracking-[-.035em] tabular-nums">{money(inAccounts + invested - owed)}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-8 gap-y-3 pt-0.5">
                  {part("Contas", inAccounts, "var(--text-muted)", "/finances/contas")}
                  {part("Investimentos", invested, "var(--accent)", "/investments")}
                  {part("Cartões a pagar", owed > 0 ? -owed : 0, "var(--danger)", "/finances/cards")}
                </div>
              </div>
              {series.length >= 2 ? (
                <>
                  <div className="mt-5 pt-4 border-t border-[var(--border)] flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px]">
                    <span>
                      Investimentos{" "}
                      {gain && <><b className={`font-semibold tabular-nums ${gain.amount >= 0 ? "text-[var(--accent)]" : "text-[var(--danger)]"}`}>{gain.amount >= 0 ? "+" : "−"}{money(Math.abs(gain.amount))}</b><span className="text-[var(--text-secondary)]">{gain.rate !== null && ` (${formatPercent(gain.rate * 100, 1, { signed: true })})`} {PERIOD_TEXT[period]}</span></>}
                    </span>
                    <span className="flex gap-4 text-[12.5px] text-[var(--text-secondary)]">
                      <span className="flex items-center gap-1.5"><i className="w-4 h-[2px] rounded bg-[var(--accent)]" aria-hidden />Valor</span>
                      <span className="flex items-center gap-1.5"><i className="w-4 border-t-2 border-dashed border-[var(--text-muted)]" aria-hidden />Aplicado</span>
                    </span>
                  </div>
                  <div className="flex-1 min-h-[220px] mt-2"><WorthChart points={series} /></div>
                </>
              ) : !loading && (
                <div className="flex-1 flex items-center justify-center"><EmptyState icon={LineChart} title="O gráfico começa no segundo dia" description="Cadastre seus investimentos e a evolução deles aparece aqui." /></div>
              )}
            </div>
          </DashboardCard>
        )}

        {on("next") && <DashboardCard {...card("next", 0.03)}><UpcomingCard holder={holder} /></DashboardCard>}

        {on("flow") && (
          <DashboardCard {...card("flow", 0.06)}>
            <div className="h-full flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className={TITLE}>Receitas e despesas</h2>
                <span className="flex gap-4 text-[12.5px] text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px] bg-[var(--accent)]" aria-hidden />Receitas</span>
                  <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px] bg-[var(--text-muted)]" aria-hidden />Despesas</span>
                </span>
              </div>
              <div className="flex-1 min-h-[280px] mt-3">
                {analyticsLoading ? <Skeleton className="h-full" /> : hasFlow ? <IncomeExpenseChart series={flow} /> : (
                  <div className="h-full flex items-center justify-center"><EmptyState icon={ArrowLeftRight} title="Nenhum lançamento ainda" description="Importe o extrato do banco para ver os últimos meses de uma vez." /></div>
                )}
              </div>
            </div>
          </DashboardCard>
        )}

        {on("health") && (
          <DashboardCard {...card("health", 0.09)}>
            <HealthCard analytics={analytics} cardUsage={limit > 0 ? used / limit : null} topPosition={byAsset[0] ? { ticker: byAsset[0].name, weight: byAsset[0].weight } : null} />
          </DashboardCard>
        )}

        {on("wallets") && (
          <DashboardCard {...card("wallets", 0.12)}>
            <div className="flex items-center justify-between mb-2"><h2 className={TITLE}>Contas e carteiras</h2><Link href="/finances/contas" className={LINK}>Ver extratos</Link></div>
            {!loading && accounts.length + portfolios.length === 0 ? (
              <EmptyState size="sm" icon={Landmark} title="Nenhuma conta cadastrada" />
            ) : (
              <ul>
                {accounts.map((a) => (
                  <li key={a.id}>
                    <Link href={`/finances/contas?conta=${a.id}`} className={ROW}>
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: accountColor(a, allAccounts.indexOf(a)) }} aria-hidden />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] font-medium truncate">{a.name}</span>
                        <span className="block text-[12.5px] text-[var(--text-muted)] truncate">{a.holder ? `${a.holder}, ` : ""}{ACCOUNT_TYPE_LABELS[a.account_type].toLowerCase()}{!a.include_in_total && ", fora do total"}</span>
                      </span>
                      <span className={`text-[13.5px] font-semibold tabular-nums ${a.balance < 0 ? "text-[var(--danger)]" : ""}`}>{money(a.balance)}</span>
                    </Link>
                  </li>
                ))}
                {portfolios.map((p) => {
                  const s = summaries.find((x) => x.portfolio_id === p.id);
                  const pnl = s ? Number(s.total_pnl_percent) : null;
                  return (
                    <li key={p.id}>
                      <Link href="/investments" className={ROW}>
                        <LineChart size={14} className="flex-shrink-0 -mx-px text-[var(--text-muted)]" aria-hidden />
                        <span className="flex-1 min-w-0">
                          <span className="block text-[13.5px] font-medium truncate">{p.name}</span>
                          <span className="block text-[12.5px] text-[var(--text-muted)] truncate">{p.holder ? `${p.holder}, ` : ""}investimentos</span>
                        </span>
                        <span className="text-right">
                          <span className="block text-[13.5px] font-semibold tabular-nums">{s ? money(Number(s.total_market_value_brl)) : ""}</span>
                          {pnl !== null && Number(s?.total_invested_brl) > 0 && <span className={`block text-[12.5px] tabular-nums ${pnl >= 0 ? "text-[var(--accent)]" : "text-[var(--danger)]"}`}>{formatPercent(pnl, 1, { signed: true })}</span>}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </DashboardCard>
        )}

        {on("tx") && (
          <DashboardCard {...card("tx", 0.15)}>
            <div className="flex items-center justify-between mb-2"><h2 className={TITLE}>Últimos lançamentos</h2><Link href="/transactions" className={LINK}>Ver todos</Link></div>
            {recentLoading ? <Skeleton className="h-64" /> : !recent?.items.length ? <EmptyState size="sm" icon={ArrowLeftRight} title="Nenhum lançamento ainda" /> : (
              <ul>
                {recent.items.map((t) => (
                  <li key={t.id} className={ROW}>
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: t.category_color ?? "var(--border-strong)" }} aria-hidden />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13.5px] font-medium truncate">{t.description || t.category_name || "Sem descrição"}</span>
                      <span className="block text-[12.5px] text-[var(--text-muted)] truncate">{Math.abs(Date.parse(t.transaction_date) - Date.now()) < 2 * 86_400_000 ? relativeDay(t.transaction_date.slice(0, 10)) : formatDay(t.transaction_date.slice(0, 10))}, {t.category_name?.toLowerCase() ?? (t.transaction_type === "transfer" ? "transferência" : "sem categoria")}</span>
                    </span>
                    <span className={`text-[13.5px] font-medium tabular-nums ${t.transaction_type === "income" ? "text-[var(--accent)]" : t.transaction_type === "transfer" ? "text-[var(--text-secondary)]" : ""}`}>{t.transaction_type === "income" ? "+" : t.transaction_type === "expense" ? "−" : ""}{money(t.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </DashboardCard>
        )}

        {on("bill") && <DashboardCard {...card("bill", 0.18)}><CardsMiniList holder={holder} /></DashboardCard>}

        {on("alloc") && (
          <DashboardCard {...card("alloc", 0.21)}>
            <h2 className={`${TITLE} mb-4`}>Alocação</h2>
            {loading ? <Skeleton className="h-40" /> : invested <= 0 ? <EmptyState size="sm" icon={Landmark} title="Nenhum investimento cadastrado" /> : (
              <>
                {/* Uma classe só não diz nada: nesse caso a quebra é por ativo. */}
                <DonutBreakdown size={150} ariaLabel="Alocação dos investimentos" items={allocation.length >= 2 ? allocation : byAsset} />
                {atRisk > 0 && <p className="mt-4 pt-3 border-t border-[var(--border)] text-[13px] text-[var(--text-secondary)]">Se ações, fundos e cripto caíssem 20%, você teria <b className="font-semibold text-[var(--text-primary)] tabular-nums">{money(atRisk * 0.2)}</b> a menos.</p>}
              </>
            )}
          </DashboardCard>
        )}

        {on("goals") && (
          <DashboardCard {...card("goals", 0.24)}>
            <div className="flex items-center justify-between mb-3"><h2 className={TITLE}>Metas</h2><Link href="/goals" className={LINK}>Ver todas</Link></div>
            {goals.length === 0 ? <EmptyState size="sm" icon={Target} title="Nenhuma meta criada" /> : (
              <ul className="flex flex-col gap-4">
                {goals.filter((g) => !g.is_archived).slice(0, 4).map((g) => (
                  <li key={g.id}>
                    <div className="flex items-baseline gap-3 text-[13.5px]">
                      <span className="flex-1 min-w-0 font-medium truncate">{g.name}</span>
                      <span className="tabular-nums">{money(g.current_amount)} <span className="text-[var(--text-muted)]">de {money(g.target_amount)}</span></span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--surface-3)] mt-2 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.min(100, g.pct_complete * 100)}%`, background: g.color ?? "var(--accent)" }} /></div>
                    <div className="text-[12.5px] text-[var(--text-muted)] mt-1">{Math.floor(g.pct_complete * 100)}%{g.target_date ? `, até ${formatDay(g.target_date.slice(0, 10))}` : ""}</div>
                  </li>
                ))}
              </ul>
            )}
          </DashboardCard>
        )}
      </div>
    </div>
  );
}
