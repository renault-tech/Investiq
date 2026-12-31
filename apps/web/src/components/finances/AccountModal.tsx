"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MoneyField } from "@/components/ui/MoneyField";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { useCreateAccount, useUpdateAccount } from "@/hooks/useAccounts";
import { ACCOUNT_TYPE_LABELS, type Account, type AccountType } from "@/lib/accounts-api";
import { HolderSelect } from "./HolderSelect";

export const ACCOUNT_COLORS = ["#8A3FC7", "#EC7000", "#F2B705", "#0B7A55", "#1D6FD1", "#C4302B", "#0A8FA3", "#6B7684"] as const;

export function AccountModal({ editing, onClose }: { editing?: Account; onClose: () => void }) {
  const [name, setName] = useState(editing?.name ?? "");
  const [type, setType] = useState<AccountType>(editing?.account_type ?? "checking");
  const [institution, setInstitution] = useState(editing?.institution ?? "");
  const [holder, setHolder] = useState(editing?.holder ?? "");
  const [opening, setOpening] = useState<number | null>(editing?.opening_balance ?? null);
  const [inTotal, setInTotal] = useState(editing?.include_in_total ?? true);
  const [color, setColor] = useState<string>(editing?.color ?? ACCOUNT_COLORS[4]);
  const [error, setError] = useState<string>();
  const create = useCreateAccount();
  const update = useUpdateAccount();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Dê um nome para a conta.");
    const input = {
      name: name.trim(),
      account_type: type,
      institution: institution.trim() || (editing ? null : undefined),
      holder: holder || (editing ? null : undefined),
      opening_balance: opening ?? 0,
      include_in_total: inTotal,
      color,
    };
    try {
      if (editing) await update.mutateAsync({ id: editing.id, input });
      else await create.mutateAsync(input);
      onClose();
    } catch {
      // o aviso já explicou; o formulário continua aberto
    }
  };

  return (
    <Modal
      title={editing ? "Editar conta" : "Nova conta"}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="account-form" loading={create.isPending || update.isPending}>Salvar</Button>
        </>
      }
    >
      <form id="account-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Input label="Nome" value={name} onChange={(e) => { setName(e.target.value); setError(undefined); }} error={error} placeholder="Nubank, Itaú, dinheiro na carteira" maxLength={100} autoFocus={!editing} />
        <div className="grid grid-cols-2 gap-3">
          <Select label="Tipo" value={type} onChange={(v) => setType(v as AccountType)} options={Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => ({ value, label }))} />
          <Input label="Banco" value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Opcional" maxLength={100} />
        </div>
        <MoneyField
          label="Saldo inicial (R$)"
          value={opening}
          onChange={setOpening}
          hint={editing
            ? "Quanto havia antes do primeiro lançamento. Para bater com o banco hoje, use Conferir saldo no extrato."
            : "Quanto há na conta agora, antes de lançar qualquer coisa. Pode ser negativo."}
        />
        <HolderSelect value={holder} onChange={setHolder} />
        <div>
          <span id="account-color" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">Cor</span>
          <div role="radiogroup" aria-labelledby="account-color" className="flex flex-wrap gap-2">
            {ACCOUNT_COLORS.map((c, i) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={`Cor ${i + 1}`}
                onClick={() => setColor(c)}
                style={{ background: c }}
                className={`w-8 h-8 rounded-full flex items-center justify-center text-white ${color === c ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface)]" : ""}`}
              >
                {color === c && <Check size={15} aria-hidden />}
              </button>
            ))}
          </div>
        </div>
        <Switch checked={inTotal} onChange={setInTotal} label="Somar no saldo total" hint="Desligue para uma conta que você só acompanha." />
      </form>
    </Modal>
  );
}
