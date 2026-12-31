"use client";

import { useState } from "react";
import { Download, FileText, Table2 } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/Button";
import { Menu, MenuItem } from "@/components/ui/Menu";

export interface ExportFilters { date_from?: string; date_to?: string; category_id?: string; transaction_type?: string; account_id?: string; holder?: string }

/** Baixar os lançamentos (planilha ou extrato) e, quando houver, o relatório. */
export function ExportMenu({ filters, filename, onReport }: { filters: ExportFilters; filename: string; onReport?: () => void }) {
  const [busy, setBusy] = useState(false);
  const download = async (format: "csv" | "ofx") => {
    setBusy(true);
    try {
      const res = await apiClient.get(`/finance/transactions/export${format === "ofx" ? ".ofx" : ""}`, { params: filters, responseType: "blob" });
      const url = URL.createObjectURL(res.data as Blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${filename}.${format}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Não foi possível gerar o arquivo. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Menu width={250} trigger={<Button variant="secondary" loading={busy}><Download size={15} /> <span className="max-sm:sr-only">Exportar</span></Button>}>
      {onReport && <MenuItem icon={FileText} onSelect={onReport} hint="PDF com resumo e gráficos">Exportar relatório</MenuItem>}
      <MenuItem icon={Table2} onSelect={() => download("csv")} hint="Abre no Excel e no Google Planilhas">Planilha (CSV)</MenuItem>
      <MenuItem icon={Download} onSelect={() => download("ofx")} hint="Para importar em outro programa">Extrato (OFX)</MenuItem>
    </Menu>
  );
}
