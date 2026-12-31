"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAccounts } from "@/hooks/useAccounts";
import { apiErrorMessage } from "@/lib/api-error";
import { capitalize, monthLabel } from "@/lib/dates";
import { listPortfolios } from "@/lib/portfolio-api";
import { DEFAULT_REPORT_OPTIONS, downloadReport, isValidSelection, recentMonths, type ReportFormat, type ReportOptions } from "@/lib/report-export";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";

export type ReportOrigin = "reports" | "finances" | "investments";

export function useReportBuilder(month: string, origin: ReportOrigin, portfolioIds: string[] = [], onDone?: () => void) {
  const queryClient = useQueryClient();
  const [options, setOptions] = useState<ReportOptions>({
    ...DEFAULT_REPORT_OPTIONS,
    month,
    portfolioIds,
    // Quem exporta de Finanças quer o fluxo de caixa, não a carteira de outra pessoa.
    includeInvestments: origin !== "finances",
    includeFinance: origin !== "investments",
  });
  const [busy, setBusy] = useState(false);
  const generate = async () => {
    setBusy(true);
    try {
      await downloadReport(options);
      queryClient.invalidateQueries({ queryKey: ["generated-reports"] });
      toast.success("Relatório gerado.");
      onDone?.();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Não foi possível gerar o relatório."));
    } finally {
      setBusy(false);
    }
  };
  return { options, setOptions, busy, generate, valid: isValidSelection(options) };
}

function Picker({ label, all, items, selected, onChange }: { label: string; all: string; items: { id: string; label: string; sub?: string | null }[]; selected: string[]; onChange: (ids: string[]) => void }) {
  const chip = (active: boolean) => `min-h-9 px-3 py-1.5 rounded-[10px] border text-[13px] text-left transition-colors ${active ? "border-[var(--accent)] bg-[var(--glow)] text-[var(--text-primary)]" : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"}`;
  if (items.length < 2) return null;
  return (
    <div role="group" aria-label={label}>
      <p className="text-[13px] text-[var(--text-secondary)] mb-2">{label}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={selected.length === 0} onClick={() => onChange([])} className={chip(selected.length === 0)}>{all}</button>
        {items.map((i) => {
          const active = selected.includes(i.id);
          return <button key={i.id} type="button" aria-pressed={active} onClick={() => onChange(active ? selected.filter((x) => x !== i.id) : [...selected, i.id])} className={chip(active)}>{i.label}{i.sub && <span className="text-[var(--text-muted)]"> {i.sub}</span>}</button>;
        })}
      </div>
    </div>
  );
}

/** Escolhas do relatório. A mesma peça na tela de Relatórios e no diálogo que
 *  Finanças e Investimentos abrem. */
export function ReportOptionsForm({ options, setOptions, valid }: Pick<ReturnType<typeof useReportBuilder>, "options" | "setOptions" | "valid">) {
  const { data: accounts = [] } = useAccounts();
  const { data: portfolios = [] } = useQuery({ queryKey: ["portfolios"], queryFn: listPortfolios, staleTime: 30_000 });
  const set = <K extends keyof ReportOptions>(key: K, value: ReportOptions[K]) => setOptions((o) => ({ ...o, [key]: value }));
  const months = recentMonths(24);
  const contents = [
    options.includeFinance && "receitas, despesas e gasto por categoria",
    options.includeInvestments && "valor investido, valor atual e resultado por carteira",
    options.includeCharts && "gráficos",
  ].filter(Boolean) as string[];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid sm:grid-cols-2 gap-4">
        <Select label="Mês" value={options.month} onChange={(v) => set("month", v)} options={(months.includes(options.month) ? months : [options.month, ...months]).map((m) => ({ value: m, label: capitalize(monthLabel(m, { year: "always" })) }))} />
        <div><p className="text-[13px] font-medium text-[var(--text-secondary)] mb-1.5">Formato</p><Segmented block size="md" ariaLabel="Formato" value={options.format} onChange={(v: ReportFormat) => set("format", v)} options={[{ value: "pdf", label: "PDF" }, { value: "xlsx", label: "Excel" }]} /></div>
      </div>
      <div className="divide-y divide-[var(--border)]">
        <div className="py-1.5"><Switch label="Finanças" hint="Receitas, despesas, saldo e categorias" checked={options.includeFinance} onChange={(v) => set("includeFinance", v)} /></div>
        <div className="py-1.5"><Switch label="Investimentos" hint="Carteiras, alocação e resultado" checked={options.includeInvestments} onChange={(v) => set("includeInvestments", v)} /></div>
        <div className="py-1.5"><Switch label="Gráficos" hint="Evolução dos meses e composição" checked={options.includeCharts} onChange={(v) => set("includeCharts", v)} /></div>
      </div>
      {options.includeFinance && <Picker label="Contas" all="Todas juntas" items={accounts.map((a) => ({ id: a.id, label: a.name, sub: a.holder }))} selected={options.accountIds} onChange={(ids) => set("accountIds", ids)} />}
      {options.includeInvestments && <Picker label="Carteiras" all="Todas" items={portfolios.map((p) => ({ id: p.id, label: p.name }))} selected={options.portfolioIds} onChange={(ids) => set("portfolioIds", ids)} />}
      <p role="status" className={`text-[13px] ${valid ? "text-[var(--text-secondary)]" : "text-[var(--danger)]"}`}>
        {valid ? `${capitalize(monthLabel(options.month, { year: "always" }))}, com ${new Intl.ListFormat("pt-BR").format(contents)}.${options.includeFinance && options.accountIds.length > 1 ? " Cada conta ganha a própria seção." : ""}` : "Escolha Finanças ou Investimentos."}
      </p>
    </div>
  );
}
