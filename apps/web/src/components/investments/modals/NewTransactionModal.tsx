"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidatePortfolios } from "@/hooks/usePositionActions";
import { apiErrorMessage } from "@/lib/api-error";
import { todayISO } from "@/lib/dates";
import { formatPlain } from "@/lib/money";
import { formatQuantity, parseBRNumber, parseBRNumberOr, parseBRQuantity, sanitizeNumericInput } from "@/lib/number-format";
import { createTransaction, type CreateTransactionInput, type PositionSummary } from "@/lib/portfolio-api";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { MoneyField } from "@/components/ui/MoneyField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";

type TxType = CreateTransactionInput["transaction_type"];
const MARKET_TYPES: { value: TxType; label: string }[] = [
  { value: "buy", label: "Compra" },
  { value: "sell", label: "Venda" },
  { value: "dividend", label: "Provento" },
  { value: "split", label: "Desdobro" },
  { value: "bonus", label: "Bonificação" },
];
const CASH_TYPES: { value: TxType; label: string }[] = [{ value: "buy", label: "Depósito" }, { value: "sell", label: "Retirada" }];

export function NewTransactionModal({ positions, defaultPositionId, onClose }: { positions: PositionSummary[]; defaultPositionId?: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [positionId, setPositionId] = useState(defaultPositionId ?? (positions.length === 1 ? positions[0].position_id : ""));
  const [type, setType] = useState<TxType>("buy");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [fees, setFees] = useState("");
  const [fx, setFx] = useState("");
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");

  const position = positions.find((p) => p.position_id === positionId);
  const byValue = position?.asset_type === "cash" || position?.asset_type === "fixed_income_br";
  const foreign = !!position && position.currency !== "BRL";
  const symbol = foreign ? position.currency : "R$";
  const qty = byValue ? amount : parseBRQuantity(quantity);
  // Desdobro e bonificação trazem ações novas sem compra. Só a bonificação tem
  // custo, e só quando a empresa declara um.
  const received = type === "split" || type === "bonus";
  const unit = byValue ? 1 : type === "split" ? 0 : type === "bonus" ? parseBRNumberOr(price, 0) : parseBRNumber(price);
  const oversold = type === "sell" && !!position && !!qty && qty > position.quantity;
  const ready = !!position && !!qty && qty > 0 && unit !== null && (received || unit > 0) && (!received || position.quantity > 0) && !!date && !oversold;
  const total = !byValue && !received && qty && unit ? qty * unit + (type === "sell" || type === "dividend" ? -1 : 1) * parseBRNumberOr(fees, 0) : null;

  const save = useMutation({
    mutationFn: () => createTransaction({
      position_id: positionId, transaction_type: type, quantity: qty!, unit_price: unit!, fees: received ? 0 : parseBRNumberOr(fees, 0),
      // Em branco, o servidor usa o câmbio do dia da compra.
      fx_rate: foreign && parseBRNumber(fx) ? parseBRNumber(fx)! : undefined,
      transaction_date: date, notes: notes.trim() || undefined,
    }),
    onSuccess: () => { invalidatePortfolios(queryClient); toast.success("Lançamento registrado."); onClose(); },
    onError: (err) => toast.error(apiErrorMessage(err, "Não foi possível registrar. Tente de novo.")),
  });

  return (
    <Modal
      title="Lançar movimentação"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="tx-form" disabled={!ready} loading={save.isPending}>Registrar</Button>
        </>
      }
    >
      <form id="tx-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (ready) save.mutate(); }}>
        <Select
          label="Ativo" value={positionId} placeholder="Escolha o ativo" searchable={positions.length > 8}
          onChange={(id) => { setPositionId(id); setType("buy"); }}
          options={positions.map((p) => ({ value: p.position_id, label: p.ticker.startsWith("CX-") ? p.asset_name : p.ticker, hint: [p.quantity > 0 && formatQuantity(p.quantity), p.broker ?? p.portfolio_name].filter(Boolean).join(" em ") || undefined }))}
        />
        <div className="overflow-x-auto [scrollbar-width:none] -mx-1 px-1">
          <Segmented block ariaLabel="Tipo" value={type} onChange={setType} options={byValue ? CASH_TYPES : MARKET_TYPES} />
        </div>
        {byValue ? (
          <MoneyField label="Valor" value={amount} onChange={setAmount} error={oversold ? "Maior que o saldo." : undefined} />
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <Input label={received ? "Quantidade recebida" : "Quantidade"} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(sanitizeNumericInput(e.target.value))} placeholder="100" error={oversold ? `Você tem ${formatQuantity(position!.quantity)}.` : undefined} hint={received && position && qty ? `Você passa a ter ${formatQuantity(position.quantity + qty)}.` : undefined} />
            {type !== "split" && <Input label={`${type === "dividend" ? "Valor por unidade" : type === "bonus" ? "Custo por ação" : "Preço"} (${symbol})`} inputMode="decimal" value={price} onChange={(e) => setPrice(sanitizeNumericInput(e.target.value))} placeholder="32,50" hint={total ? `Total ${symbol} ${formatPlain(total)}` : type === "bonus" ? "O valor que a empresa informou, se houver." : undefined} />}
          </div>
        )}
        <div className={`grid gap-4 ${byValue ? "" : foreign ? "sm:grid-cols-3" : "grid-cols-2"}`}>
          <DateField label="Data" value={date} onChange={setDate} max={todayISO()} />
          {!byValue && !received && <Input label={`Taxas (${symbol})`} inputMode="decimal" value={fees} onChange={(e) => setFees(sanitizeNumericInput(e.target.value))} placeholder="0,00" />}
          {foreign && <Input label="Câmbio (R$)" inputMode="decimal" value={fx} onChange={(e) => setFx(sanitizeNumericInput(e.target.value))} placeholder="Do dia" />}
        </div>
        <Input label="Observação" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" maxLength={500} />
      </form>
    </Modal>
  );
}
