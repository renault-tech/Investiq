"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useAlerts, useCreateAlert, useDeleteAlert, useUpdateAlert } from "@/hooks/useAlerts";
import { formatBR } from "@/lib/dates";
import { formatTickerPrice, tickerCurrency } from "@/lib/market-instruments";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { MoneyField } from "@/components/ui/MoneyField";
import { Panel } from "@/components/ui/Panel";
import { Segmented } from "@/components/ui/Segmented";

/** Avisos de preço. Com `ticker`, só os daquele ativo. */
export function PriceAlerts({ ticker, price, className }: { ticker?: string; price?: number | null; className?: string }) {
  const { data = [], isLoading } = useAlerts();
  const update = useUpdateAlert();
  const remove = useDeleteAlert();
  const [creating, setCreating] = useState(false);
  const alerts = ticker ? data.filter((a) => a.ticker === ticker) : data;

  return (
    <Panel title="Avisos de preço" className={className} aside={<Button size="sm" variant="ghost" onClick={() => setCreating(true)}><Plus size={15} aria-hidden /> Novo aviso</Button>}>
      {!isLoading && alerts.length === 0 ? (
        <p className="text-[13.5px] text-[var(--text-secondary)]">Escolha um preço e receba um aviso quando {ticker ?? "o ativo"} chegar lá.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] -my-2">
          {alerts.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2.5 text-[13.5px]">
              <div className="flex-1 min-w-0">
                <span className="font-medium">{ticker ? "" : `${a.ticker} `}</span>
                <span className="text-[var(--text-secondary)]">{a.alert_type === "price_above" ? "acima de " : "abaixo de "}</span>
                <span className="tabular-nums font-medium">{formatTickerPrice(a.ticker, Number(a.threshold))}</span>
                {a.triggered_at && <span className="block text-[12.5px] text-[var(--text-muted)] mt-0.5">Avisou em {formatBR(a.triggered_at.slice(0, 10))}</span>}
              </div>
              <Button size="sm" variant="ghost" aria-pressed={a.is_active} onClick={() => update.mutate({ id: a.id, input: { is_active: !a.is_active } })}>
                {a.is_active ? "Pausar" : a.triggered_at ? "Avisar de novo" : "Retomar"}
              </Button>
              <button type="button" onClick={() => remove.mutate(a.id)} aria-label={`Excluir aviso de ${a.ticker}`} className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--surface-3)]"><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      )}
      {creating && <AlertModal ticker={ticker} price={price} onClose={() => setCreating(false)} />}
    </Panel>
  );
}

function AlertModal({ ticker: fixed, price, onClose }: { ticker?: string; price?: number | null; onClose: () => void }) {
  const create = useCreateAlert();
  const [ticker, setTicker] = useState(fixed ?? "");
  const [type, setType] = useState<"price_above" | "price_below">("price_above");
  const [threshold, setThreshold] = useState<number | null>(null);
  const code = ticker.trim().toUpperCase();
  const ready = !!code && !!threshold && threshold > 0;
  const already = price != null && !!threshold && (type === "price_above" ? price >= threshold : price <= threshold);

  return (
    <Modal title="Novo aviso de preço" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" form="alert-form" disabled={!ready} loading={create.isPending}>Criar aviso</Button></>}>
      <form id="alert-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (ready) create.mutate({ ticker: code, alert_type: type, threshold: threshold! }, { onSuccess: onClose }); }}>
        {!fixed && <Input label="Código do ativo" value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} placeholder="PETR4" autoFocus maxLength={20} />}
        <Segmented block ariaLabel="Quando avisar" value={type} onChange={setType} options={[{ value: "price_above", label: "Quando subir até" }, { value: "price_below", label: "Quando cair até" }]} />
        <MoneyField label={code && tickerCurrency(code) === "USD" ? "Preço em dólar" : "Preço"} value={threshold} onChange={setThreshold} autoFocus={!!fixed}
          hint={price != null && fixed ? `Agora está em ${formatTickerPrice(fixed, price)}` : undefined} />
        {already && <p className="text-[13px] text-[var(--warning)]">O preço já passou desse valor, então o aviso sai em seguida.</p>}
      </form>
    </Modal>
  );
}
