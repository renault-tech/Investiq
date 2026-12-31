"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { useCreateCard, useUpdateCard } from "@/hooks/useCards";
import { CardInput, CreditCard } from "@/lib/cards-api";
import { BRAND_LABELS, CARD_COLOR_NAMES, CARD_COLORS, plastic } from "@/lib/card-look";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MoneyField } from "@/components/ui/MoneyField";
import { Select } from "@/components/ui/Select";
import { WalletSelect, accountOf } from "@/components/finances/WalletSelect";
import { HolderSelect } from "@/components/finances/HolderSelect";

const DAYS = [{ value: "", label: "Não sei" }, ...Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: `Dia ${i + 1}` }))];

export function CardModal({ card, onClose }: { card?: CreditCard; onClose: () => void }) {
  const [name, setName] = useState(card?.name ?? "");
  const [brand, setBrand] = useState<string>(card?.brand ?? "");
  const [last4, setLast4] = useState(card?.last4 ?? "");
  const [limit, setLimit] = useState<number | null>(card?.credit_limit ?? null);
  const [closingDay, setClosingDay] = useState(card?.closing_day ? String(card.closing_day) : "");
  const [dueDay, setDueDay] = useState(card?.due_day ? String(card.due_day) : "");
  const [holder, setHolder] = useState(card?.holder ?? "");
  const [payFrom, setPayFrom] = useState(card?.payment_account_id ? `acc:${card.payment_account_id}` : "");
  const [color, setColor] = useState(card?.color ?? CARD_COLORS[0]);
  const [errors, setErrors] = useState<{ name?: string; last4?: string }>({});

  const create = useCreateCard();
  const update = useUpdateCard();
  const pending = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Dê um nome para reconhecer o cartão.";
    if (last4 && last4.length !== 4) next.last4 = "São 4 números.";
    setErrors(next);
    if (Object.keys(next).length) return;
    const input: CardInput = {
      name: name.trim(),
      brand: (brand || undefined) as CardInput["brand"],
      last4: last4 || null,
      credit_limit: limit || null,
      closing_day: closingDay ? Number(closingDay) : undefined,
      due_day: dueDay ? Number(dueDay) : undefined,
      holder: holder || null,
      payment_account_id: accountOf(payFrom),
      color,
    };
    try {
      if (card) await update.mutateAsync({ id: card.id, input });
      else await create.mutateAsync(input);
      onClose();
    } catch {
      // o aviso já explicou; o formulário continua preenchido
    }
  };

  return (
    <Modal
      title={card ? "Editar cartão" : "Novo cartão"}
      onClose={onClose}
      maxWidth="lg"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="card-form" loading={pending}>Salvar</Button>
        </>
      }
    >
      <form id="card-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Input label="Apelido" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} placeholder="Nubank, Itaú Click, cartão da casa" maxLength={100} autoFocus={!card} />

        <div className="grid grid-cols-2 gap-3">
          <Select label="Bandeira" value={brand} onChange={setBrand} placeholder="Escolha" options={Object.entries(BRAND_LABELS).map(([value, label]) => ({ value, label }))} />
          <Input label="Final do cartão" value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} error={errors.last4} inputMode="numeric" placeholder="1234" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Select label="Fecha no dia" value={closingDay} onChange={setClosingDay} options={DAYS} searchable={false} placeholder="Não sei" />
          <Select label="Vence no dia" value={dueDay} onChange={setDueDay} options={DAYS} searchable={false} placeholder="Não sei" />
        </div>
        <p className="-mt-2 text-[12px] text-[var(--text-muted)]">
          {closingDay
            ? `Compra feita do dia ${closingDay} em diante cai na fatura seguinte.`
            : "Com o dia de fechamento, cada compra vai sozinha para a fatura certa. Ele vem impresso na fatura."}
        </p>

        <MoneyField label="Limite (R$)" value={limit} onChange={setLimit} placeholder="Opcional" />
        <WalletSelect label="Conta que paga a fatura" value={payFrom} onChange={setPayFrom} noneLabel="Escolher na hora de pagar" />
        <HolderSelect value={holder} onChange={setHolder} />

        <div>
          <span id="card-color" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">Cor</span>
          <div role="radiogroup" aria-labelledby="card-color" className="grid grid-cols-8 gap-2">
            {CARD_COLORS.map((c, i) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={CARD_COLOR_NAMES[i]}
                onClick={() => setColor(c)}
                style={{ background: plastic(c) }}
                className={`h-[34px] rounded-[8px] border border-[var(--border-strong)] flex items-center justify-center text-white transition-shadow ${color === c ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface)]" : ""}`}
              >
                {color === c && <Check size={16} aria-hidden />}
              </button>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  );
}
