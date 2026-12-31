"use client";

import { useState } from "react";
import type { Account } from "@/lib/accounts-api";
import { useAdjustBalance } from "@/hooks/useAccounts";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { MoneyField } from "@/components/ui/MoneyField";
import { formatBRL } from "@/lib/money";

/** O banco mostra um número, o app outro: informa-se o do banco e a diferença
 *  vira um lançamento de ajuste, visível no extrato. */
export function AdjustBalanceModal({ account, onClose }: { account: Account; onClose: () => void }) {
  const [balance, setBalance] = useState<number | null>(null);
  const adjust = useAdjustBalance();
  const diff = balance === null ? 0 : Math.round((balance - account.balance) * 100) / 100;
  const save = () => {
    if (balance === null) return;
    if (diff === 0) return onClose();
    adjust.mutate({ id: account.id, balance }, { onSuccess: onClose });
  };

  return (
    <Modal
      title="Conferir saldo"
      description={account.name}
      onClose={onClose}
      maxWidth="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button onClick={save} loading={adjust.isPending} disabled={balance === null}>{diff === 0 && balance !== null ? "Está certo" : "Ajustar"}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-[13.5px] text-[var(--text-secondary)]">
          Aqui a conta tem <span className="tabular-nums font-medium text-[var(--text-primary)]">{formatBRL(account.balance)}</span>. Quanto o banco mostra?
        </p>
        <MoneyField label="Saldo no banco (R$)" value={balance} onChange={setBalance} onEnter={save} autoFocus />
        {balance !== null && (
          <p className="text-[13px] text-[var(--text-secondary)]">
            {diff === 0
              ? "Os dois batem."
              : <>Entra um ajuste de <span className="tabular-nums font-medium text-[var(--text-primary)]">{diff > 0 ? "+" : "−"}{formatBRL(Math.abs(diff))}</span> com a data de hoje. Se lembrar qual gasto faltou, prefira lançar ele.</>}
          </p>
        )}
      </div>
    </Modal>
  );
}
