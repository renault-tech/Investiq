"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidatePortfolios } from "@/hooks/usePositionActions";
import { apiErrorMessage } from "@/lib/api-error";
import { ASSET_CLASSES, suggestAssetType } from "@/lib/asset-type-suggest";
import { formatBR, todayISO } from "@/lib/dates";
import { formatPlain } from "@/lib/money";
import { parseBRNumber, parseBRQuantity, sanitizeNumericInput } from "@/lib/number-format";
import { addPosition, createTransaction, type Portfolio } from "@/lib/portfolio-api";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { MoneyField } from "@/components/ui/MoneyField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";

type Kind = "market" | "fixed_income" | "cash";

/** Renda fixa e reserva não têm código de bolsa, mas o ativo precisa de um. */
function syntheticTicker(name: string): string {
  const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `CX-${slug}`.slice(0, 20);
}

/** Sem `portfolioId` (vendo todas as carteiras), a pessoa escolhe para onde vai. */
export function AddPositionModal({ portfolios, portfolioId: current, onClose }: { portfolios: Portfolio[]; portfolioId: string | null; onClose: () => void }) {
  const [portfolioId, setPortfolioId] = useState(current ?? portfolios[0]?.id ?? "");
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<Kind>("market");
  const [ticker, setTicker] = useState("");
  const [assetClass, setAssetClass] = useState("stock_br");
  // Até a pessoa escolher, a classe acompanha o formato do código (HGLG11 é FII).
  const [classTouched, setClassTouched] = useState(false);
  const [name, setName] = useState("");
  const [rate, setRate] = useState("");
  const [maturity, setMaturity] = useState("");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(todayISO());
  const [broker, setBroker] = useState("");
  const [target, setTarget] = useState("");

  const market = kind === "market";
  const identity = (market ? ticker : name).trim();
  const qty = market ? parseBRQuantity(quantity) : amount;
  // Renda fixa e reserva valem R$ 1 por unidade: a quantidade é o próprio valor.
  const unit = market ? parseBRNumber(price) : 1;
  const foreign = assetClass === "stock_us" || (assetClass === "crypto" && !/BRL$/.test(ticker)) || assetClass === "commodity";
  const total = market && qty && unit ? qty * unit : null;
  const targetValue = parseBRNumber(target);
  const targetError = targetValue !== null && (targetValue < 0 || targetValue > 100) ? "Entre 0 e 100." : undefined;

  const save = useMutation({
    mutationFn: async () => {
      const details = kind === "fixed_income" ? [rate.trim(), maturity && `vence ${formatBR(maturity)}`].filter(Boolean).join(", ") : "";
      const position = (await addPosition(portfolioId, {
        ticker: market ? identity : syntheticTicker(identity),
        broker: broker.trim() || undefined,
        target_weight: targetValue !== null ? targetValue / 100 : undefined,
        asset_type: market ? assetClass : kind === "cash" ? "cash" : "fixed_income_br",
        name: market ? undefined : details ? `${identity} (${details})` : identity,
      })) as { id: string };
      if (qty && unit) {
        // Sem câmbio: o servidor usa o do dia, pela moeda do ativo.
        await createTransaction({ position_id: position.id, transaction_type: "buy", quantity: qty, unit_price: unit, fees: 0, transaction_date: date });
      }
    },
    onSuccess: () => { toast.success(`${identity} entrou na carteira.`); onClose(); },
    onError: (err) => toast.error(apiErrorMessage(err, "Não foi possível adicionar. Confira o código do ativo.")),
    // O ativo pode ter sido criado antes de a compra falhar.
    onSettled: () => invalidatePortfolios(queryClient),
  });

  const ready = !!portfolioId && !!identity && !targetError && !!date;

  return (
    <Modal
      title="Adicionar ativo"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="position-form" disabled={!ready} loading={save.isPending}>Adicionar</Button>
        </>
      }
    >
      <form id="position-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (ready) save.mutate(); }}>
        <Segmented block size="md" ariaLabel="Tipo de investimento" value={kind} onChange={setKind} options={[{ value: "market", label: "Bolsa e cripto" }, { value: "fixed_income", label: "Renda fixa" }, { value: "cash", label: "Reserva" }]} />

        {!current && <Select label="Carteira" value={portfolioId} onChange={setPortfolioId} options={portfolios.map((p) => ({ value: p.id, label: p.name, hint: p.holder ?? undefined }))} />}

        {market ? (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                label="Código"
                value={ticker}
                onChange={(e) => {
                  const next = e.target.value.toUpperCase().trim();
                  setTicker(next);
                  if (!classTouched) setAssetClass(suggestAssetType(next) ?? "stock_br");
                }}
                placeholder="PETR4, HGLG11, AAPL"
                maxLength={20}
                autoFocus
              />
              <Select label="Classe" value={assetClass} onChange={(v) => { setAssetClass(v); setClassTouched(true); }} options={ASSET_CLASSES} />
              <Input label="Quantidade" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(sanitizeNumericInput(e.target.value))} placeholder="100" hint="Fração com vírgula: 0,5" />
              <Input label={`Preço de compra (${foreign ? "US$" : "R$"})`} inputMode="decimal" value={price} onChange={(e) => setPrice(sanitizeNumericInput(e.target.value))} placeholder="32,50" hint={total ? `Total ${foreign ? "US$" : "R$"} ${formatPlain(total)}` : "Preço por unidade"} />
            </div>
          </>
        ) : (
          <>
            <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "cash" ? "Cofrinho Mercado Pago" : "Tesouro IPCA+ 2029"} maxLength={60} autoFocus />
            <MoneyField label={kind === "cash" ? "Valor guardado" : "Valor investido"} value={amount} onChange={setAmount} hint="O valor não acompanha o mercado. Atualize quando quiser." />
            {kind === "fixed_income" && (
              <div className="grid sm:grid-cols-2 gap-4">
                <Input label="Taxa" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="110% do CDI" maxLength={40} />
                <DateField label="Vencimento" value={maturity} onChange={setMaturity} clearable />
              </div>
            )}
          </>
        )}

        <div className="grid sm:grid-cols-3 gap-4">
          <DateField label={market ? "Data da compra" : "Data"} value={date} onChange={setDate} max={todayISO()} />
          <Input label={market ? "Corretora" : "Instituição"} value={broker} onChange={(e) => setBroker(e.target.value)} placeholder="Opcional" maxLength={80} />
          <Input label="Meta na carteira (%)" inputMode="decimal" value={target} onChange={(e) => setTarget(sanitizeNumericInput(e.target.value))} placeholder="Opcional" error={targetError} />
        </div>
        {market && <p className="text-[12.5px] text-[var(--text-muted)]">Sem quantidade e preço, o ativo entra só para acompanhar.</p>}
      </form>
    </Modal>
  );
}
