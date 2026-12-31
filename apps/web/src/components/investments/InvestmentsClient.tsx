"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Download, FileText, LineChart, Plus, Table2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { downloadBlob } from "@/lib/download";
import { apiErrorMessage } from "@/lib/api-error";
import { matchesHolder } from "@/lib/holders";
import { formatBRL } from "@/lib/money";
import { periodGain } from "@/lib/net-worth";
import { formatPercent } from "@/lib/number-format";
import { CONSOLIDATED_ID, listPortfolios, type PerformancePeriod, type Portfolio, type PositionSummary } from "@/lib/portfolio-api";
import { useDashboardLayout, type DashboardCardSpec } from "@/hooks/useDashboardLayout";
import { useMask } from "@/hooks/useMask";
import { usePortfolioBenchmark } from "@/hooks/usePortfolioBenchmark";
import { usePortfolioLookThrough } from "@/hooks/usePortfolioLookThrough";
import { usePortfolioPerformance } from "@/hooks/usePortfolioPerformance";
import { usePortfolioSummary } from "@/hooks/usePortfolioSummary";
import { useHolderScope } from "@/store/useFinanceScopeStore";
import { useUIStore } from "@/store/useUIStore";
import { assetTypeLabel, formatCurrencyExact, PERIODS } from "@/components/charts/chartTheme";
import { DonutBreakdown } from "@/components/charts/DonutBreakdown";
import { HolderFilter } from "@/components/finances/HolderSelect";
import { ExportReportModal } from "@/components/reports/ExportReportModal";
import { Button } from "@/components/ui/Button";
import { CustomizeBar } from "@/components/ui/CustomizeBar";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Menu, MenuItem } from "@/components/ui/Menu";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { AuditPanel } from "./AuditPanel";
import { AddPositionModal } from "./modals/AddPositionModal";
import { ManagePositionModal } from "./modals/ManagePositionModal";
import { NewTransactionModal } from "./modals/NewTransactionModal";
import { PortfolioModal } from "./modals/PortfolioModal";
import { PortfolioPicker } from "./PortfolioPicker";
import { positionName, PositionsTable } from "./PositionsTable";
import { ReviewCard } from "./ReviewCard";
import { RiskEfficiencyCard } from "./RiskEfficiencyCard";

const loading = () => <Skeleton className="h-full min-h-40" />;
const WorthChart = dynamic(() => import("@/components/overview/WorthChart").then((m) => m.WorthChart), { ssr: false, loading });
const BenchmarkChart = dynamic(() => import("@/components/charts/BenchmarkChart").then((m) => m.BenchmarkChart), { ssr: false, loading });
const IncomePanel = dynamic(() => import("./IncomePanel").then((m) => m.IncomePanel), { ssr: false, loading });

const CARDS: DashboardCardSpec[] = [
  { id: "hero", label: "Evolução", defaultSpan: 8, minSpan: 6 },
  { id: "alloc", label: "Alocação", defaultSpan: 4, minSpan: 3 },
  { id: "review", label: "Destaques", defaultSpan: 12, minSpan: 3 },
  { id: "positions", label: "Ativos", defaultSpan: 12, minSpan: 8 },
  { id: "benchmark", label: "Comparação com o mercado", defaultSpan: 8, minSpan: 6 },
  { id: "risk", label: "Risco", defaultSpan: 4, minSpan: 3 },
  { id: "income", label: "Proventos", defaultSpan: 8, minSpan: 4 },
  { id: "lookthrough", label: "Por dentro dos fundos", defaultSpan: 4, minSpan: 3 },
];
const PERIOD_TEXT: Record<PerformancePeriod, string> = { "1m": "em 1 mês", "3m": "em 3 meses", "6m": "em 6 meses", "1y": "em 1 ano", "2y": "em 2 anos", max: "desde o começo" };
const UNKNOWN = new Set(["Não classificado", "Não mapeado"]);
type Slice = "sector" | "country" | "class";
type Dialog = "portfolio" | "position" | "transaction" | "report" | null;

export function InvestmentsClient({ initialPortfolios }: { initialPortfolios: Portfolio[] }) {
  const mask = useMask();
  const money = (v: number) => mask(formatBRL(v));
  const customize = useUIStore((s) => s.customize);
  const layout = useDashboardLayout("investments", CARDS);
  const [holder, setHolder] = useHolderScope();
  const [chosen, setChosen] = useState<string | null>(null);
  const [period, setPeriod] = useState<PerformancePeriod>("1y");
  const [allocBy, setAllocBy] = useState<"type" | "asset" | null>(null);
  const [slice, setSlice] = useState<Slice>("sector");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [txPosition, setTxPosition] = useState<PositionSummary | null>(null);
  const [managing, setManaging] = useState<PositionSummary | null>(null);

  const { data: all = initialPortfolios, isLoading: portfoliosLoading } = useQuery({
    queryKey: ["portfolios"], queryFn: listPortfolios, staleTime: 30_000, initialDataUpdatedAt: 0,
    initialData: initialPortfolios.length > 0 ? initialPortfolios : undefined,
  });
  const portfolios = useMemo(() => all.filter((p) => matchesHolder(p.holder, holder)), [all, holder]);
  // "Todas" vem somada do servidor com as carteiras de todo mundo: com um titular
  // escolhido ela some, para não misturar o dinheiro de outra pessoa.
  const canShowAll = portfolios.length > 1 && portfolios.length === all.length;
  const valid = chosen && (chosen === CONSOLIDATED_ID ? canShowAll : portfolios.some((p) => p.id === chosen));
  const activeId = valid ? chosen : canShowAll ? CONSOLIDATED_ID : portfolios[0]?.id ?? null;
  const consolidated = activeId === CONSOLIDATED_ID;

  // Vindo de outra tela com ?carteira=<id>.
  useEffect(() => { const id = new URLSearchParams(window.location.search).get("carteira"); if (id) setChosen(id); }, []);

  const { data: summary, isLoading, isError, refetch } = usePortfolioSummary(activeId);
  const { data: performance = [], isLoading: performanceLoading } = usePortfolioPerformance(activeId, period);
  const { data: benchmark = [], isLoading: benchmarkLoading } = usePortfolioBenchmark(activeId, period);
  const { data: inside } = usePortfolioLookThrough(activeId);

  const positions = summary?.positions ?? [];
  const value = summary?.total_market_value_brl ?? 0;
  const points = performance.map((p) => ({ date: p.date, value: p.total_value, invested: p.total_invested }));
  const gain = periodGain(points);
  const cdi = benchmark.at(-1);
  const vsCdi = cdi?.cdi_pct ? (cdi.portfolio_pct / cdi.cdi_pct) * 100 : null;

  const allocMode = allocBy ?? ((summary?.allocation_by_type.length ?? 0) < 2 ? "asset" : "type");
  const allocation = allocMode === "type"
    ? (summary?.allocation_by_type ?? []).map((a) => ({ name: assetTypeLabel(a.asset_type), value: a.value, weight: a.weight }))
    : positions.filter((p) => p.quantity > 0).map((p) => ({ name: positionName(p), value: p.market_value_brl, weight: p.weight }));
  const abroad = positions.filter((p) => p.currency !== "BRL" && p.quantity > 0);
  const abroadByCurrency = Object.entries(abroad.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.currency]: (acc[p.currency] ?? 0) + p.market_value_native }), {}));
  const abroadBRL = abroad.reduce((s, p) => s + p.market_value_brl, 0);

  const buckets = (slice === "sector" ? inside?.by_sector : slice === "country" ? inside?.by_country : inside?.by_asset_class) ?? [];
  const bucketsKnown = buckets.some((b) => !UNKNOWN.has(b.label));

  async function exportCsv() {
    try {
      const res = await apiClient.get(`/portfolios/${activeId}/export`, { responseType: "blob" });
      downloadBlob(res.data as Blob, `${summary?.portfolio_name ?? "carteira"}.csv`);
    } catch (err) { toast.error(apiErrorMessage(err, "Não foi possível exportar.")); }
  }

  const card = (id: string, delay: number) => ({
    id, delay, customize,
    label: layout.specById[id]?.label ?? id, span: layout.spanOf(id), minSpan: layout.specById[id]?.minSpan,
    dragged: layout.dragged, onDragStart: layout.handleDragStart, onDrop: layout.handleDrop,
    onHide: layout.hide, onSpanChange: layout.setSpan, order: layout.order.indexOf(id),
  });
  const on = (id: string) => !layout.isHidden(id);
  const metric = (label: string, text: string | null, note?: string, tone?: number) => text !== null && (
    <div>
      <dt className="text-[12.5px] text-[var(--text-secondary)]">{label}</dt>
      <dd className={`text-[16px] font-semibold tabular-nums mt-0.5 ${tone === undefined ? "" : tone >= 0 ? "text-[var(--accent)]" : "text-[var(--danger)]"}`}>{isLoading ? <Skeleton className="h-5 w-20" /> : text}</dd>
      {note && <dd className="text-[12.5px] text-[var(--text-muted)]">{note}</dd>}
    </div>
  );

  // Os diálogos ficam fora da troca entre "sem carteira" e a tela cheia: dentro
  // dela, a lista terminar de carregar apagava o que a pessoa estava digitando.
  const dialogs = (
    <>
      {dialog === "portfolio" && <PortfolioModal onCreated={setChosen} onClose={() => setDialog(null)} />}
      {dialog === "position" && activeId && <AddPositionModal portfolios={portfolios} portfolioId={consolidated ? null : activeId} onClose={() => setDialog(null)} />}
      {dialog === "transaction" && <NewTransactionModal positions={positions} defaultPositionId={txPosition?.position_id} onClose={() => { setDialog(null); setTxPosition(null); }} />}
      {managing && <ManagePositionModal position={managing} onClose={() => setManaging(null)} />}
      {dialog === "report" && <ExportReportModal month={new Date().toLocaleDateString("sv-SE").slice(0, 7)} origin="investments" defaultPortfolioIds={consolidated ? portfolios.map((p) => p.id) : activeId ? [activeId] : []} onClose={() => setDialog(null)} />}
    </>
  );

  if (!portfoliosLoading && all.length === 0) return (
    <>
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <EmptyState icon={LineChart} title="Nenhuma carteira ainda" description="Uma carteira reúne seus investimentos: ações, fundos, renda fixa, cripto e reserva." action={<Button onClick={() => setDialog("portfolio")}>Criar carteira</Button>} />
    </div>
    {dialogs}
    </>
  );

  return (
    <>
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <HolderFilter value={holder} onChange={setHolder} />
        <div className="min-w-0 max-w-full max-md:order-last max-md:w-full"><PortfolioPicker portfolios={portfolios} activeId={activeId} showAll={canShowAll} onChange={setChosen} /></div>
        <div className="ml-auto hidden md:flex items-center gap-2">
          <Button variant="ghost" onClick={() => setDialog("portfolio")}>Nova carteira</Button>
          <Button variant="secondary" disabled={positions.length === 0} onClick={() => { setTxPosition(null); setDialog("transaction"); }}><ArrowLeftRight size={16} aria-hidden /> Movimentação</Button>
          <Button variant="secondary" aria-label="Adicionar ativo" disabled={!activeId} onClick={() => setDialog("position")}><Plus size={16} aria-hidden /> Ativo</Button>
        </div>
        <div className="ml-auto md:hidden">
          <Menu trigger={<Button variant="secondary"><Plus size={16} aria-hidden /> Adicionar</Button>}>
            {positions.length > 0 && <MenuItem icon={ArrowLeftRight} onSelect={() => { setTxPosition(null); setDialog("transaction"); }}>Movimentação</MenuItem>}
            {activeId && <MenuItem icon={LineChart} onSelect={() => setDialog("position")}>Ativo</MenuItem>}
            <MenuItem icon={Wallet} onSelect={() => setDialog("portfolio")}>Nova carteira</MenuItem>
          </Menu>
        </div>
      </div>
      {customize && <CustomizeBar hidden={layout.hiddenCards} onRestore={layout.restore} onReset={layout.reset} />}

      {portfolios.length === 0 && !portfoliosLoading ? (
        <EmptyState icon={LineChart} title="Nenhuma carteira deste titular" action={<Button variant="secondary" onClick={() => setHolder("")}>Ver todas</Button>} />
      ) : isError ? (
        <ErrorState title="Não foi possível carregar a carteira." onRetry={refetch} />
      ) : (
        <>
          <div className="responsive-grid-12 grid gap-4" style={{ gridTemplateColumns: "repeat(12,1fr)" }}>
            {on("hero") && (
              <DashboardCard {...card("hero", 0)}>
                <div className="h-full flex flex-col">
                  <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
                    <div>
                      <h2 className="text-[13px] text-[var(--text-secondary)]">{consolidated ? `${portfolios.length} carteiras` : summary?.portfolio_name ?? "Carteira"}</h2>
                      {isLoading ? <Skeleton className="h-11 w-52 mt-1" /> : <p className="text-[clamp(28px,2.6vw,42px)] leading-[1.15] font-semibold tracking-[-.035em] tabular-nums">{money(value)}</p>}
                    </div>
                    <dl className="flex flex-wrap gap-x-8 gap-y-3 pt-0.5">
                      {metric("Aplicado", money(summary?.total_invested_brl ?? 0))}
                      {metric((summary?.total_pnl_absolute ?? 0) >= 0 ? "Lucro" : "Prejuízo", money(Math.abs(summary?.total_pnl_absolute ?? 0)), formatPercent(summary?.total_pnl_percent ?? 0, 1, { signed: true }), summary?.total_pnl_absolute ?? 0)}
                      {metric("Rende por ano", summary?.xirr_percent != null ? formatPercent(summary.xirr_percent, 1, { signed: true }) : null, "considera a data de cada aporte", summary?.xirr_percent ?? 0)}
                      {metric("No exterior", abroadBRL > 0 ? abroadByCurrency.map(([c, v]) => mask(formatCurrencyExact(v, c))).join(" + ") : null, `${formatPercent(value > 0 ? (abroadBRL / value) * 100 : 0, 0)} da carteira`)}
                    </dl>
                  </div>
                  <div className="mt-5 pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-[13px]">
                    <span>
                      {gain ? <>Rendeu <b className={`font-semibold tabular-nums ${gain.amount >= 0 ? "text-[var(--accent)]" : "text-[var(--danger)]"}`}>{gain.amount >= 0 ? "" : "-"}{money(Math.abs(gain.amount))}</b> <span className="text-[var(--text-secondary)]">{PERIOD_TEXT[period]}{vsCdi !== null && vsCdi > 0 && `, ${formatPercent(vsCdi, 0)} do CDI`}</span></> : <span className="text-[var(--text-secondary)]">Evolução</span>}
                    </span>
                    <Segmented ariaLabel="Período" value={period} onChange={setPeriod} options={PERIODS} />
                  </div>
                  <div className="flex-1 min-h-[250px] mt-3">
                    {performanceLoading ? <Skeleton className="h-full" /> : points.length > 1 ? <WorthChart points={points} /> : <div className="h-full flex items-center justify-center"><EmptyState icon={LineChart} title="O gráfico começa no segundo dia" description="Lance as compras com a data em que aconteceram para ver o histórico agora." /></div>}
                  </div>
                </div>
              </DashboardCard>
            )}
            {on("alloc") && (
              <DashboardCard {...card("alloc", 0.03)}>
                <div className="flex items-center justify-between gap-3 mb-5">
                  <h2 className="text-[14px] font-semibold">Alocação</h2>
                  <Segmented ariaLabel="Agrupar por" value={allocMode} onChange={setAllocBy} options={[{ value: "type", label: "Classe" }, { value: "asset", label: "Ativo" }]} />
                </div>
                {isLoading ? <Skeleton className="h-52" /> : allocation.length === 0 ? <EmptyState size="sm" icon={LineChart} title="Nenhum valor investido" /> : <DonutBreakdown size={168} ariaLabel="Alocação da carteira" items={allocation} />}
              </DashboardCard>
            )}
            {on("positions") && (
              <DashboardCard {...card("positions", 0.06)}>
                <PositionsTable
                  positions={positions}
                  isLoading={isLoading}
                  onAddTransaction={(p) => { setTxPosition(p); setDialog("transaction"); }}
                  onManage={setManaging}
                  toolbar={positions.length > 0 && (
                    <div className="flex items-center gap-1">
                      <Link href="/analysis" className="h-8 px-3 rounded-[10px] inline-flex items-center text-[12.5px] font-medium whitespace-nowrap text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]">Análise escrita</Link>
                      <Menu trigger={<Button size="sm" variant="secondary"><Download size={15} aria-hidden /> Exportar</Button>}>
                        <MenuItem icon={FileText} onSelect={() => setDialog("report")}>Exportar relatório</MenuItem>
                        {!consolidated && <MenuItem icon={Table2} onSelect={exportCsv}>Planilha CSV</MenuItem>}
                      </Menu>
                    </div>
                  )}
                />
              </DashboardCard>
            )}
            {on("benchmark") && (
              <DashboardCard {...card("benchmark", 0.09)}>
                <h2 className="text-[14px] font-semibold mb-3">Comparação com o mercado</h2>
                <div className="h-[330px]">{benchmarkLoading ? <Skeleton className="h-full" /> : benchmark.length > 1 ? <BenchmarkChart data={benchmark} /> : <div className="h-full flex items-center justify-center"><EmptyState size="sm" icon={LineChart} title="Sem histórico para comparar ainda" /></div>}</div>
              </DashboardCard>
            )}
            {on("risk") && <DashboardCard {...card("risk", 0.12)}><RiskEfficiencyCard benchmark={benchmark} /></DashboardCard>}
            {on("income") && <DashboardCard {...card("income", 0.15)}><IncomePanel portfolioIds={consolidated ? portfolios.map((p) => p.id) : activeId ? [activeId] : []} /></DashboardCard>}
            {on("review") && <DashboardCard {...card("review", 0.18)}><ReviewCard positions={positions} /></DashboardCard>}
            {on("lookthrough") && (
              <DashboardCard {...card("lookthrough", 0.21)}>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
                  <h2 className="text-[14px] font-semibold">Por dentro dos fundos</h2>
                  <Segmented ariaLabel="Ver por" value={slice} onChange={setSlice} options={[{ value: "sector", label: "Setor" }, { value: "country", label: "País" }, { value: "class", label: "Classe" }]} />
                </div>
                <p className="text-[12.5px] text-[var(--text-muted)] mb-4">Abre cada ETF e soma o que ele tem com o resto da carteira.</p>
                {!bucketsKnown ? <p className="py-6 text-[13.5px] text-[var(--text-secondary)]">Ainda não há essa classificação para os seus ativos.</p> : (
                  <>
                    <DonutBreakdown size={140} ariaLabel="Composição da carteira" items={buckets.map((b) => ({ name: b.label, value: b.value_brl, weight: b.weight }))} />
                    {slice === "country" && inside && inside.country_coverage < 0.95 && <p className="mt-3 text-[12.5px] text-[var(--text-muted)]">Dado confiável para {formatPercent(inside.country_coverage * 100, 0)} da carteira.</p>}
                  </>
                )}
              </DashboardCard>
            )}
          </div>
          {activeId && !consolidated && <AuditPanel portfolioId={activeId} />}
        </>
      )}
    </div>
    {dialogs}
    </>
  );
}
