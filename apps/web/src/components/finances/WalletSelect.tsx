"use client";

import { ReactNode } from "react";
import { CreditCard as CardIcon, Landmark } from "lucide-react";
import { Select, SelectOption } from "@/components/ui/Select";
import { useAccounts } from "@/hooks/useAccounts";
import { useCards } from "@/hooks/useCards";
import { useMask } from "@/hooks/useMask";
import { formatBRL } from "@/lib/money";

/** "acc:<id>", "card:<id>" ou "" (sem conta). */
export type Wallet = string;

export const accountOf = (w: Wallet) => (w.startsWith("acc:") ? w.slice(4) : null);
export const cardOf = (w: Wallet) => (w.startsWith("card:") ? w.slice(5) : null);

interface WalletSelectProps {
  value: Wallet;
  onChange: (value: Wallet) => void;
  label?: ReactNode;
  cards?: boolean;
  /** Texto da opção vazia; ausente = escolha obrigatória. */
  noneLabel?: string;
  exclude?: Wallet;
  error?: string;
}

/** Onde o dinheiro entra ou sai: contas e, em despesas, também cartões. */
export function WalletSelect({ value, onChange, label, cards: withCards, noneLabel, exclude, error }: WalletSelectProps) {
  const { data: accounts = [] } = useAccounts();
  const { data: cards = [] } = useCards();
  const mask = useMask();

  const options: SelectOption[] = [
    ...accounts.filter((a) => a.is_active).map((a) => ({
      value: `acc:${a.id}`,
      label: a.name,
      hint: [a.holder, mask(formatBRL(a.balance))].filter(Boolean).join(" · "),
      icon: <Landmark size={16} aria-hidden className="flex-shrink-0 text-[var(--text-muted)]" style={a.color ? { color: a.color } : undefined} />,
      group: withCards && cards.length > 0 ? "Contas" : undefined,
    })),
    ...(withCards ? cards.filter((c) => c.is_active) : []).map((c) => ({
      value: `card:${c.id}`,
      label: c.name,
      hint: [c.holder, c.last4 && `final ${c.last4}`].filter(Boolean).join(" · ") || undefined,
      icon: <CardIcon size={16} aria-hidden className="flex-shrink-0 text-[var(--text-muted)]" style={c.color ? { color: c.color } : undefined} />,
      group: "Cartões de crédito",
    })),
    ...(noneLabel ? [{ value: "", label: noneLabel, group: undefined }] : []),
  ].filter((o) => !exclude || o.value !== exclude);

  return <Select label={label} value={value} onChange={onChange} options={options} placeholder="Escolha a conta" error={error} />;
}
