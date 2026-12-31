"use client";

import { useState } from "react";
import { Download, FileText, Trash2 } from "lucide-react";
import { useDeleteGeneratedReport, useDownloadGeneratedReport, useGeneratedReports, useQuickGenerateReport } from "@/hooks/useGeneratedReports";
import { capitalize, formatBR, monthLabel, todayISO } from "@/lib/dates";
import { REPORT_TYPE_LABELS, type GeneratedReport, type QuickReportType } from "@/lib/generated-reports-api";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { Skeleton } from "@/components/ui/Skeleton";
import { ReportOptionsForm, useReportBuilder } from "./ReportBuilder";

const ICON_BUTTON = "w-9 h-9 rounded-[9px] flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-3)] transition-colors";

/** "março de 2026", "2026": o período do arquivo, quando ele tem um. */
function periodOf(report: GeneratedReport): string {
  const { month, year } = report.params as { month?: string; year?: number };
  return month ? capitalize(monthLabel(month, { year: "always" })) : year ? String(year) : "";
}
const sizeOf = (bytes: number) => (bytes < 1024 ? "1 KB" : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`);

export function ReportsClient() {
  const today = todayISO();
  const year = today.slice(0, 4);
  const builder = useReportBuilder(today.slice(0, 7), "reports");
  const { data: reports = [], isLoading } = useGeneratedReports();
  const quick = useQuickGenerateReport();
  const download = useDownloadGeneratedReport();
  const remove = useDeleteGeneratedReport();
  const [deleting, setDeleting] = useState<GeneratedReport | null>(null);

  const files: { type: QuickReportType; title: string; text: string; params: Record<string, string>; name: string }[] = [
    { type: "consolidated-statement", title: "Extrato completo", text: "Todos os lançamentos, um por linha", params: {}, name: "extrato-completo.csv" },
    { type: "benchmark-performance", title: "Rentabilidade e índices", text: "Carteira, CDI, Ibovespa, Nasdaq e S&P 500 em 12 meses", params: { period: "1y" }, name: "rentabilidade.csv" },
    { type: "tax-report", title: `Impostos de ${year}`, text: "Apuração mensal, DARF e bens e direitos", params: { year }, name: `impostos-${year}.csv` },
  ];

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start">
      <Panel title="Relatório do mês" data-tour="report-builder">
        <ReportOptionsForm {...builder} />
        <div className="mt-6"><Button onClick={builder.generate} disabled={!builder.valid} loading={builder.busy}>Gerar relatório</Button></div>
      </Panel>

      <div className="flex flex-col gap-4 min-w-0">
        <Panel title="Planilhas em CSV">
          <ul className="divide-y divide-[var(--border)] -my-2">
            {files.map((f) => (
              <li key={f.type} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0"><p className="text-[13.5px] font-medium">{f.title}</p><p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">{f.text}</p></div>
                <Button size="sm" variant="secondary" aria-label={`Baixar ${f.title}`} loading={quick.isPending && quick.variables?.type === f.type} disabled={quick.isPending} onClick={() => quick.mutate({ type: f.type, params: f.params, fileName: f.name })}>Baixar</Button>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Gerados antes">
          {isLoading ? <Skeleton className="h-32" /> : reports.length === 0 ? <EmptyState size="sm" icon={FileText} title="Nenhum arquivo ainda" description="O que você gerar fica guardado aqui para baixar de novo." /> : (
            <ul className="divide-y divide-[var(--border)] -my-2">
              {reports.map((r) => {
                const label = [REPORT_TYPE_LABELS[r.report_type], periodOf(r)].filter(Boolean).join(", ");
                return (
                  <li key={r.id} className="flex items-center gap-2 py-2.5">
                    <div className="flex-1 min-w-0"><p className="text-[13.5px] font-medium truncate">{label}</p><p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">{r.format === "xlsx" ? "Excel" : r.format.toUpperCase()}, {sizeOf(r.file_size)}, {formatBR(r.created_at.slice(0, 10))}</p></div>
                    <button type="button" aria-label={`Baixar ${label}`} onClick={() => download.mutate(r)} className={`${ICON_BUTTON} hover:text-[var(--text-primary)]`}><Download size={16} /></button>
                    <button type="button" aria-label={`Excluir ${label}`} onClick={() => setDeleting(r)} className={`${ICON_BUTTON} hover:text-[var(--danger)]`}><Trash2 size={16} /></button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      {deleting && <ConfirmModal title="Excluir arquivo" message="O arquivo sai da lista. Seus lançamentos não mudam e você pode gerar outro." confirmLabel="Excluir" isPending={remove.isPending} onClose={() => setDeleting(null)} onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })} />}
    </div>
  );
}
