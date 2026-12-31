"use client";

import { useRef, useState } from "react";
import { FileText, FileUp, WandSparkles } from "lucide-react";
import { useAccounts } from "@/hooks/useAccounts";
import { useCategories } from "@/hooks/useFinance";
import { useCategorizeImportBatchWithAI, useConfirmImportBatch, useDiscardImportBatch, useImportBatch, useUploadStatement } from "@/hooks/useImport";
import { formatBRL } from "@/lib/money";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { ImportReviewTable } from "./ImportReviewTable";

type Show = "all" | "uncategorized" | "duplicates";

export function ImportClient() {
  const { data: accounts = [] } = useAccounts();
  const active = accounts.filter((a) => a.is_active);
  const [picked, setPicked] = useState("");
  // Com uma conta só não há o que escolher.
  const accountId = picked || (active.length === 1 ? active[0].id : "");
  const [batchId, setBatchId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [show, setShow] = useState<Show>("all");
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: categories = [] } = useCategories();
  const { data: batch, isLoading } = useImportBatch(batchId);
  const upload = useUploadStatement();
  const confirm = useConfirmImportBatch();
  const suggest = useCategorizeImportBatchWithAI();
  const discard = useDiscardImportBatch();

  const send = (file?: File) => {
    if (inputRef.current) inputRef.current.value = "";
    if (file && !upload.isPending) upload.mutate({ file, bankAccountId: accountId || undefined }, { onSuccess: (r) => { setBatchId(r.id); setShow("all"); } });
  };

  if (batchId && (isLoading || !batch)) {
    return <div className="p-4 md:px-7 md:py-6"><Skeleton className="h-[420px] rounded-[var(--radius-card)]" /></div>;
  }

  if (batch) {
    const selected = batch.rows.filter((r) => r.is_selected);
    const sum = (type: "income" | "expense") => selected.filter((r) => r.transaction_type === type).reduce((s, r) => s + r.amount, 0);
    const uncategorized = batch.rows.filter((r) => !r.category_id);
    const duplicates = batch.rows.filter((r) => r.is_duplicate);
    const rows = show === "uncategorized" ? uncategorized : show === "duplicates" ? duplicates : batch.rows;
    const account = accounts.find((a) => a.id === batch.bank_account_id);
    return (
      <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14">
        <Panel className="max-w-[1100px]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold truncate">{batch.file_name}</h2>
              <p className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                {selected.length} de {batch.rows.length} vão para {account?.name ?? "nenhuma conta"}: entradas de {formatBRL(sum("income"))} e saídas de {formatBRL(sum("expense"))}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => discard.mutate(batch.id, { onSuccess: () => setBatchId(null) })} loading={discard.isPending}>Descartar</Button>
              {uncategorized.length > 0 && (
                <Button variant="secondary" onClick={() => suggest.mutate(batch.id)} loading={suggest.isPending}><WandSparkles size={15} /> Sugerir categorias</Button>
              )}
              <Button onClick={() => confirm.mutate(batch.id, { onSuccess: () => setBatchId(null) })} loading={confirm.isPending} disabled={selected.length === 0}>
                Importar {selected.length || ""}
              </Button>
            </div>
          </div>
          {batch.rows.length === 0 ? (
            <EmptyState icon={FileText} title="Nenhum lançamento neste arquivo" description="Confira se o período escolhido no banco tinha movimento." />
          ) : (
            <>
              {(uncategorized.length > 0 || duplicates.length > 0) && (
                <Segmented
                  className="mt-4"
                  ariaLabel="Mostrar"
                  value={show}
                  onChange={setShow}
                  options={[
                    { value: "all", label: "Tudo" },
                    { value: "uncategorized", label: `Sem categoria (${uncategorized.length})` },
                    { value: "duplicates", label: `Parecidos (${duplicates.length})` },
                  ]}
                />
              )}
              <div className="mt-3">
                {rows.length === 0 ? <p className="py-10 text-center text-[13.5px] text-[var(--text-secondary)]">Nenhum lançamento aqui.</p> : <ImportReviewTable batch={{ ...batch, rows }} categories={categories} />}
              </div>
            </>
          )}
        </Panel>
      </div>
    );
  }

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] items-start">
      <Panel title="Importar extrato">
        <Select
          label="Conta de destino"
          value={accountId}
          onChange={setPicked}
          placeholder="Escolha a conta do extrato"
          options={active.map((a) => ({ value: a.id, label: a.name, hint: a.holder ?? undefined }))}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); send(e.dataTransfer.files[0]); }}
          disabled={upload.isPending}
          className={`mt-4 w-full rounded-[14px] border border-dashed px-6 py-14 flex flex-col items-center gap-1 text-center transition-colors ${
            dragging ? "border-[var(--accent)] bg-[var(--glow)]" : "border-[var(--border-strong)] hover:bg-[var(--surface-2)]"}`}
        >
          <FileUp size={26} className="text-[var(--text-secondary)] mb-2" aria-hidden />
          <span className="text-[15px] font-medium">{upload.isPending ? "Lendo o arquivo" : "Solte o arquivo aqui ou clique para escolher"}</span>
          <span className="text-[13px] text-[var(--text-secondary)]">OFX ou CSV</span>
        </button>
        <input ref={inputRef} type="file" accept=".ofx,.csv,.txt" className="hidden" aria-label="Arquivo do extrato" onChange={(e) => send(e.target.files?.[0])} />
      </Panel>
      <Panel title="Como funciona">
        <ul className="flex flex-col gap-3.5 text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
          <li>No site ou app do banco, procure por “exportar extrato” e prefira o formato OFX: ele traz um código por lançamento e evita repetições.</li>
          <li>Você confere tudo antes de gravar. O que for parecido com algo já lançado vem desmarcado.</li>
          <li>As categorias saem das suas escolhas anteriores. Corrigiu uma vez, a próxima importação já acerta.</li>
          <li>Fatura de cartão em PDF entra pela tela Cartões, no menu da fatura.</li>
        </ul>
      </Panel>
    </div>
  );
}
