"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useDeletePosition, useDeleteTransaction, usePositionTransactions, useUpdatePosition, useUpdateTransaction } from "@/hooks/usePositionActions";
import { useMask } from "@/hooks/useMask";
import { formatCurrencyExact } from "@/components/charts/chartTheme";
import { ASSET_CLASSES } from "@/lib/asset-type-suggest";
import { formatBR, todayISO } from "@/lib/dates";
import { formatQuantity, parseBRNumber, parseBRNumberOr, parseBRQuantityOr, sanitizeNumericInput } from "@/lib/number-format";
import type { InvestmentTransaction, PositionSummary } from "@/lib/portfolio-api";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";

const TX_LABELS: Record<string, string> = { buy: "Compra", sell: "Venda", dividend: "Provento", split: "Desdobro", bonus: "Bonificação" };
const plain = (n: number) => formatQuantity(n).replace(/\./g, "");
const ICON = "w-9 h-9 flex items-center justify-center rounded-[9px] text-[var(--text-muted)] hover:bg-[var(--surface-3)]";

function TransactionRow({ txn, currency }: { txn: InvestmentTransaction; currency: string }) {
  const mask = useMask();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [quantity, setQuantity] = useState(plain(txn.quantity));
  const [price, setPrice] = useState(plain(txn.unit_price));
  const [fees, setFees] = useState(txn.fees ? plain(txn.fees) : "");
  const [date, setDate] = useState(txn.transaction_date.slice(0, 10));

  if (mode === "delete") return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <span className="text-[13px]">Apagar este lançamento? A posição será recalculada.</span>
      <span className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setMode("view")}>Voltar</Button><Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate(txn.id)}>Apagar</Button></span>
    </li>
  );
  if (mode === "edit") {
    const input = { quantity: parseBRQuantityOr(quantity, 0), unit_price: parseBRNumberOr(price, 0), fees: parseBRNumberOr(fees, 0), transaction_date: date };
    return (
      <li className="py-3">
        <form className="grid grid-cols-2 sm:grid-cols-4 gap-3" onSubmit={(e) => { e.preventDefault(); update.mutate({ transactionId: txn.id, input }, { onSuccess: () => setMode("view") }); }}>
          <Input label="Quantidade" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(sanitizeNumericInput(e.target.value))} autoFocus />
          <Input label="Preço" inputMode="decimal" value={price} onChange={(e) => setPrice(sanitizeNumericInput(e.target.value))} />
          <Input label="Taxas" inputMode="decimal" value={fees} onChange={(e) => setFees(sanitizeNumericInput(e.target.value))} placeholder="0,00" />
          <DateField label="Data" value={date} onChange={setDate} max={todayISO()} />
          <div className="col-span-full flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode("view")}>Cancelar</Button>
            <Button type="submit" size="sm" loading={update.isPending} disabled={input.quantity <= 0 || input.unit_price <= 0 || !date}>Salvar</Button>
          </div>
        </form>
      </li>
    );
  }
  return (
    <li className="flex items-center gap-2 py-2">
      <span className="flex-1 min-w-0">
        <span className="block text-[13.5px]"><b className="font-medium">{TX_LABELS[txn.transaction_type] ?? txn.transaction_type}</b> de {mask(formatQuantity(txn.quantity))} a {formatCurrencyExact(txn.unit_price, currency)}</span>
        <span className="block text-[12.5px] text-[var(--text-muted)]">{formatBR(txn.transaction_date.slice(0, 10))}{txn.notes ? `, ${txn.notes}` : ""}</span>
      </span>
      <span className="text-[13.5px] font-medium tabular-nums">{mask(formatCurrencyExact(txn.quantity * txn.unit_price, currency))}</span>
      <button type="button" className={`${ICON} hover:text-[var(--text-primary)]`} aria-label="Editar lançamento" onClick={() => setMode("edit")}><Pencil size={15} /></button>
      <button type="button" className={`${ICON} hover:text-[var(--danger)]`} aria-label="Apagar lançamento" onClick={() => setMode("delete")}><Trash2 size={15} /></button>
    </li>
  );
}

export function ManagePositionModal({ position, onClose }: { position: PositionSummary; onClose: () => void }) {
  const { data: transactions = [], isLoading } = usePositionTransactions(position.position_id);
  const update = useUpdatePosition();
  const remove = useDeletePosition();
  const [broker, setBroker] = useState(position.broker ?? "");
  const [target, setTarget] = useState(position.target_weight != null ? plain(position.target_weight * 100) : "");
  const [assetClass, setAssetClass] = useState(position.asset_type);
  const [confirming, setConfirming] = useState(false);

  const classifiable = position.asset_type !== "cash" && position.asset_type !== "fixed_income_br";
  const targetValue = parseBRNumber(target);
  const targetError = targetValue !== null && (targetValue < 0 || targetValue > 100) ? "Entre 0 e 100." : undefined;
  const label = position.ticker.startsWith("CX-") ? position.asset_name : position.ticker;

  return (
    <Modal title={label} onClose={onClose} maxWidth="lg">
      <form
        className="grid sm:grid-cols-[1fr_1fr_1fr_auto] items-start gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate({ positionId: position.position_id, input: { broker: broker.trim() || null, target_weight: targetValue === null ? null : targetValue / 100, ...(classifiable ? { asset_type: assetClass } : {}) } });
        }}
      >
        <Input label="Corretora" value={broker} onChange={(e) => setBroker(e.target.value)} placeholder="Opcional" maxLength={80} />
        <Input label="Meta na carteira (%)" inputMode="decimal" value={target} onChange={(e) => setTarget(sanitizeNumericInput(e.target.value))} placeholder="Opcional" error={targetError} />
        {classifiable && <Select label="Classe" value={assetClass} onChange={setAssetClass} options={assetClass === "stock" ? [{ value: "stock", label: "Sem classe" }, ...ASSET_CLASSES] : ASSET_CLASSES} hint="Define a regra do imposto." />}
        <Button type="submit" variant="secondary" loading={update.isPending} disabled={!!targetError} className="sm:mt-[26px]">Salvar</Button>
      </form>

      <h3 className="text-[14px] font-semibold mt-7">Lançamentos</h3>
      {isLoading ? <Skeleton className="h-24 mt-3" /> : transactions.length === 0 ? (
        <p className="text-[13.5px] text-[var(--text-muted)] mt-2">Nenhum lançamento. Este ativo está só em acompanhamento.</p>
      ) : (
        <ul className="mt-1 divide-y divide-[var(--border)]">{transactions.map((t) => <TransactionRow key={t.id} txn={t} currency={position.currency} />)}</ul>
      )}

      <div className="mt-6 pt-4 border-t border-[var(--border)]">
        {confirming ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13.5px]">Tirar {label} da carteira apaga também os lançamentos dele.</span>
            <span className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Voltar</Button><Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate(position.position_id, { onSuccess: onClose })}>Tirar da carteira</Button></span>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="inline-flex items-center gap-2 h-9 text-[13px] text-[var(--danger)] hover:underline underline-offset-2"><Trash2 size={15} /> Tirar da carteira</button>
        )}
      </div>
    </Modal>
  );
}
