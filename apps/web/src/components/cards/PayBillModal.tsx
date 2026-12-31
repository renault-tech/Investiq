"use client";

import { useState } from "react";
import { Bill, CreditCard } from "@/lib/cards-api";
import { usePayBill } from "@/hooks/useCards";
import { useAccounts } from "@/hooks/useAccounts";
import { useMask } from "@/hooks/useMask";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { MoneyField } from "@/components/ui/MoneyField";
import { WalletSelect, accountOf } from "@/components/finances/WalletSelect";
import { monthLabel, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

/** Pagar a fatura move dinheiro da conta para o cartão. Não vira despesa de
 *  novo: a despesa já foi contada em cada compra. */
export function PayBillModal({ card, bill, onClose }: { card: CreditCard; bill: Bill; onClose: () => void }) {
  const mask = useMask();
  const { data: accounts = [] } = useAccounts();
  const pay = usePayBill();
  const [from, setFrom] = useState(card.payment_account_id ? `acc:${card.payment_account_id}` : "");
  const [amount, setAmount] = useState<number | null>(bill.remaining);
  const [paidOn, setPaidOn] = useState(todayISO());

  const account = accounts.find((a) => a.id === accountOf(from));
  const partial = amount !== null && amount > 0 && amount < bill.remaining;
  const error = amount !== null && amount > bill.remaining ? `O que falta pagar é ${formatBRL(bill.remaining)}.` : undefined;

  const submit = () => {
    if (!amount || error) return;
    pay.mutate(
      { cardId: card.id, month: bill.month, input: { account_id: accountOf(from), amount, paid_on: paidOn } },
      { onSuccess: onClose }
    );
  };

  return (
    <Modal
      title={`Pagar fatura de ${monthLabel(bill.month)}`}
      description={card.name}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button onClick={submit} loading={pay.isPending} disabled={!amount || !!error}>
            {partial ? "Registrar pagamento parcial" : "Registrar pagamento"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <MoneyField
          label="Valor pago (R$)"
          value={amount}
          onChange={setAmount}
          error={error}
          onEnter={submit}
          hint={partial ? `Ficam faltando ${formatBRL(bill.remaining - (amount ?? 0))} nesta fatura.` : undefined}
        />
        <WalletSelect label="Saiu de" value={from} onChange={setFrom} noneLabel="Outra conta, fora do app" />
        <DateField label="Data do pagamento" value={paidOn} onChange={setPaidOn} max={todayISO()} />
        {account && amount !== null && !error && (
          <p className="text-[13px] text-[var(--text-secondary)]">
            {account.name} fica com <span className="tabular-nums font-medium text-[var(--text-primary)]">{mask(formatBRL(account.balance - amount))}</span>.
          </p>
        )}
      </div>
    </Modal>
  );
}
