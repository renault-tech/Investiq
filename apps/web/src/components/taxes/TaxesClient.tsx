"use client";

import { useState } from "react";
import { CalendarPlus, Download } from "lucide-react";
import { useQuickGenerateReport } from "@/hooks/useGeneratedReports";
import { useMask } from "@/hooks/useMask";
import { useDarfList, useInformeRendimentos, useTaxApuration } from "@/hooks/useTaxes";
import { buildDarfs } from "@/lib/darf";
import { formatBR, monthLabel, relativeDay, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { formatQuantity } from "@/lib/number-format";
import { useUIStore } from "@/store/useUIStore";
import { assetTypeLabel } from "@/components/charts/chartTheme";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";

const EXEMPTION = 20_000;
const TH = "px-3 py-2 text-[12.5px] font-medium text-[var(--text-muted)] whitespace-nowrap text-right first:text-left first:pl-0 last:pr-0";
const TD = "px-3 py-2.5 text-right tabular-nums whitespace-nowrap first:text-left first:pl-0 last:pr-0";

export function TaxesClient() {
  const mask = useMask();
  const money = (v: number) => mask(formatBRL(v));
  const today = todayISO();
  const thisYear = Number(today.slice(0, 4));
  const [selected, setSelected] = useState(String(thisYear));
  const year = Number(selected);
  const { data: apuration, isLoading } = useTaxApuration(year);
  const { data: darfList } = useDarfList(year);
  const { data: informe } = useInformeRendimentos(year);
  const generate = useQuickGenerateReport();
  const openComposer = useUIStore((s) => s.openComposer);

  const { darfs, carried } = buildDarfs(darfList?.items ?? []);
  const months = apuration?.months ?? [];
  const soldThisMonth = months.find((m) => m.month === today.slice(0, 7) && m.asset_class === "stock_br")?.total_sales ?? 0;
  const left = EXEMPTION - soldThisMonth;

  const totals = [
    { label: `Imposto de ${year}`, value: apuration?.total_tax_due_year },
    { label: "Prejuízo a compensar em ações", value: apuration?.loss_carry_forward_stock_br },
    { label: "Prejuízo a compensar em FIIs", value: apuration?.loss_carry_forward_fii },
    { label: "Proventos recebidos", value: informe?.dividends_total },
  ];

  // Sem vendas no ano, os três quadros dividem a linha em vez de sobrar um vazio.
  const quiet = !isLoading && months.length === 0;

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented ariaLabel="Ano" value={selected} onChange={setSelected} options={[0, 1, 2, 3].map((n) => ({ value: String(thisYear - n), label: String(thisYear - n) }))} />
        <Button variant="secondary" size="sm" loading={generate.isPending} onClick={() => generate.mutate({ type: "tax-report", params: { year }, fileName: `impostos-${year}.csv` })}><Download size={15} aria-hidden /> Baixar o ano em CSV</Button>
      </div>

      <Panel>
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-5">
          {totals.map((t) => <div key={t.label}><dt className="text-[13px] text-[var(--text-secondary)]">{t.label}</dt><dd className="text-[clamp(18px,1.6vw,26px)] font-semibold tracking-[-.03em] tabular-nums mt-0.5">{t.value === undefined ? <Skeleton className="h-7 w-28" /> : money(t.value)}</dd></div>)}
        </dl>
      </Panel>

      <div className={`grid gap-4 ${quiet ? "lg:grid-cols-[repeat(auto-fit,minmax(300px,1fr))]" : "xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]"}`}>
        <Panel title="Mês a mês" className={quiet ? "" : "xl:row-span-2"}>
          {isLoading ? <Skeleton className="h-40" /> : months.length === 0 ? (
            <p className="text-[13.5px] text-[var(--text-secondary)]">Nenhuma venda de ações ou FIIs em {year}. Ao lançar uma venda em Investimentos, o resultado do mês aparece aqui.</p>
          ) : (
            <div className="overflow-x-auto [scrollbar-width:thin]">
              <table className="w-full text-[13.5px]">
                <thead><tr className="border-b border-[var(--border)]">{["Mês", "Vendido", "Resultado", "Prejuízo usado", "Base", "Imposto"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {months.map((r) => (
                    <tr key={`${r.month}-${r.asset_class}`}>
                      <td className={TD}><span className="block">{monthLabel(r.month)}</span><span className="block text-[12.5px] text-[var(--text-muted)]">{assetTypeLabel(r.asset_class)}</span></td>
                      <td className={TD}>{money(r.total_sales)}</td>
                      <td className={`${TD} font-medium`} style={{ color: r.gross_result >= 0 ? "var(--accent)" : "var(--danger)" }}>{money(r.gross_result)}</td>
                      <td className={`${TD} text-[var(--text-secondary)]`}>{money(Math.max(0, r.loss_carried_in - r.loss_carried_out))}</td>
                      <td className={`${TD} text-[var(--text-secondary)]`}>{r.exempt ? "Isento" : money(r.taxable_base)}</td>
                      <td className={`${TD} font-semibold`}>{money(r.tax_due)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {year === thisYear && (
          <Panel title="Isenção deste mês">
            <p className="text-[13.5px] text-[var(--text-secondary)]">{left >= 0 ? <>Você ainda pode vender <b className="font-semibold text-[var(--text-primary)] tabular-nums">{money(left)}</b> em ações sem pagar imposto sobre o lucro.</> : <>As vendas de ações passaram de {formatBRL(EXEMPTION)}, então o lucro do mês é tributado.</>}</p>
            <div className="h-2 rounded-full bg-[var(--surface-3)] overflow-hidden mt-4"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (soldThisMonth / EXEMPTION) * 100)}%`, background: left >= 0 ? "var(--accent)" : "var(--warning)" }} /></div>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-2 tabular-nums">{money(soldThisMonth)} vendidos de {formatBRL(EXEMPTION)}. FIIs não têm isenção.</p>
          </Panel>
        )}

        <Panel title="DARF a pagar" data-tour="tax-darf">
          {darfs.length === 0 ? <p className="text-[13.5px] text-[var(--text-secondary)]">Nenhum imposto devido em {year}.</p> : (
            <ul className="divide-y divide-[var(--border)] -my-2">
              {darfs.map((d) => (
                <li key={d.month} className="py-3">
                  <div className="flex items-baseline justify-between gap-3"><span className="text-[13.5px] font-medium">Vendas de {monthLabel(d.month).toLowerCase()}</span><span className="text-[15px] font-semibold tabular-nums">{money(d.amount)}</span></div>
                  <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">Código {d.code}, vence {formatBR(d.dueDate)}{d.dueDate >= today ? ` (${relativeDay(d.dueDate)})` : ""}</p>
                  {d.parts.length > 1 && <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">{d.parts.map((p) => `${p.label} ${money(p.amount)}`).join(", ")}</p>}
                  <button type="button" onClick={() => openComposer({ type: "expense", description: `DARF ${d.code} de ${monthLabel(d.month).toLowerCase()}`, amount: Math.round(d.amount * 100) / 100, date: d.dueDate })} className="inline-flex items-center gap-1.5 min-h-8 mt-1 text-[13px] text-[var(--accent)] hover:underline"><CalendarPlus size={15} aria-hidden /> Lançar nas contas a pagar</button>
                </li>
              ))}
            </ul>
          )}
          {carried > 0 && <p className="text-[12.5px] text-[var(--text-secondary)] mt-4">{money(carried)} ficam para o próximo mês com imposto: a Receita não aceita DARF abaixo de {formatBRL(10)}.</p>}
        </Panel>
      </div>

      <Panel title="Para a declaração" data-tour="tax-informe" aside={informe ? `Posição em ${formatBR(informe.snapshot_date)}` : undefined}>
        {!informe ? <Skeleton className="h-40" /> : (
          <div className="grid gap-x-10 gap-y-7 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
            <div className="min-w-0">
              <h3 className="text-[13px] text-[var(--text-secondary)] mb-2">Bens e direitos, pelo que você pagou</h3>
              {informe.positions_snapshot.length === 0 ? <p className="text-[13.5px] text-[var(--text-secondary)]">Nenhuma ação ou FII nesta data.</p> : (
                <div className="overflow-x-auto [scrollbar-width:thin]">
                  <table className="w-full text-[13.5px]">
                    <thead><tr className="border-b border-[var(--border)]">{["Ativo", "Quantidade", "Preço médio", "Custo total"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr></thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {informe.positions_snapshot.map((p) => (
                        <tr key={p.ticker}>
                          <td className={TD}><span className="font-medium">{p.ticker}</span> <span className="text-[12.5px] text-[var(--text-muted)]">{assetTypeLabel(p.asset_type)}</span></td>
                          <td className={TD}>{mask(formatQuantity(p.quantity))}</td>
                          <td className={`${TD} text-[var(--text-secondary)]`}>{money(p.avg_cost)}</td>
                          <td className={`${TD} font-medium`}>{money(p.total_cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div>
              <h3 className="text-[13px] text-[var(--text-secondary)] mb-2">Proventos por ativo</h3>
              {informe.dividends_by_asset.length === 0 ? <p className="text-[13.5px] text-[var(--text-secondary)]">Nenhum provento lançado em {year}.</p> : (
                <dl className="divide-y divide-[var(--border)]">{informe.dividends_by_asset.map((d) => <div key={d.ticker} className="flex justify-between py-2 text-[13.5px]"><dt>{d.ticker}</dt><dd className="tabular-nums font-medium">{money(d.total)}</dd></div>)}</dl>
              )}
            </div>
          </div>
        )}
      </Panel>

      <p className="text-[12.5px] text-[var(--text-muted)] max-w-[90ch]">A conta cobre vendas comuns de ações brasileiras e FIIs, pelo preço médio. Day trade, ativos no exterior, cripto, ETFs e renda fixa têm outras regras e ficam de fora. Confira com um contador antes de declarar.</p>
    </div>
  );
}
