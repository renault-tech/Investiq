"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { CardInvoice, CreditCard } from "@/lib/cards-api";
import { useUploadInvoice } from "@/hooks/useCards";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { addMonths, monthLabel } from "@/lib/dates";

/** Importar a fatura do banco: o arquivo é lido e as compras vão para conferência
 *  antes de qualquer lançamento. */
export function ImportInvoiceModal({ card, month: initialMonth, onClose, onReady }: {
  card: CreditCard; month: string; onClose: () => void; onReady: (invoice: CardInvoice) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [month, setMonth] = useState(initialMonth);
  const [over, setOver] = useState(false);
  const upload = useUploadInvoice(card.id);

  const send = (file: File | undefined) => {
    if (!file || upload.isPending) return;
    upload.mutate(
      { file, referenceMonth: `${month}-01` },
      { onSuccess: (invoice) => (invoice.status === "review" ? onReady(invoice) : onClose()) }
    );
  };

  return (
    <Modal title="Importar fatura" description={card.name} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Select
          label="A fatura vence em"
          value={month}
          onChange={setMonth}
          options={Array.from({ length: 15 }, (_, i) => addMonths(initialMonth, 2 - i)).map((m) => ({ value: m, label: monthLabel(m, { year: "always" }) }))}
          searchable={false}
          disabled={upload.isPending}
        />
        <button
          type="button"
          disabled={upload.isPending}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]); }}
          className={`rounded-[14px] border border-dashed px-5 py-9 flex flex-col items-center gap-2 text-center transition-colors ${
            over ? "border-[var(--accent)] bg-[var(--glow)]" : "border-[var(--border-strong)] bg-[var(--surface-2)] hover:border-[var(--accent)]"}`}
        >
          {upload.isPending ? (
            <>
              <Loader2 size={22} className="animate-spin text-[var(--accent)]" />
              <span className="text-[14px] font-medium">Lendo as compras do arquivo</span>
              <span className="text-[12.5px] text-[var(--text-muted)]">Pode levar até um minuto.</span>
            </>
          ) : (
            <>
              <FileUp size={22} className="text-[var(--text-secondary)]" />
              <span className="text-[14px] font-medium">Solte o PDF ou CSV aqui, ou clique para escolher</span>
              <span className="text-[12.5px] text-[var(--text-muted)]">Você confere tudo antes de lançar.</span>
            </>
          )}
        </button>
        <input ref={inputRef} type="file" accept=".pdf,.csv,.txt,application/pdf,text/csv" className="hidden" onChange={(e) => { send(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
    </Modal>
  );
}
