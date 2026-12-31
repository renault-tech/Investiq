"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ReportOptionsForm, useReportBuilder, type ReportOrigin } from "./ReportBuilder";

export function ExportReportModal({ onClose, month, origin = "reports", defaultPortfolioIds }: { onClose: () => void; month: string; origin?: ReportOrigin; defaultPortfolioIds?: string[] }) {
  const builder = useReportBuilder(month, origin, defaultPortfolioIds, onClose);
  return (
    <Modal title="Exportar relatório" onClose={onClose} maxWidth="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={builder.generate} disabled={!builder.valid} loading={builder.busy}>Gerar relatório</Button></>}>
      <ReportOptionsForm {...builder} />
    </Modal>
  );
}
