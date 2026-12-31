"use client";

import { ReactNode, useState } from "react";
import type { FinanceTransaction } from "@/lib/finance-api";
import { useDeleteTransaction } from "@/hooks/useFinance";
import { seriesRole } from "@/lib/transactions";
import { DeleteTransactionModal } from "./DeleteTransactionModal";
import { TransactionModal } from "./TransactionModal";

/** Editar e excluir, iguais em toda lista. Lançamento avulso some na hora e o
 *  aviso traz "Desfazer"; o que se repete pergunta até onde excluir. */
export function useTransactionDialogs({ onRemoved }: { onRemoved?: (id: string) => void } = {}): {
  edit: (txn: FinanceTransaction) => void;
  remove: (txn: FinanceTransaction) => void;
  dialogs: ReactNode;
} {
  const [editing, setEditing] = useState<FinanceTransaction>();
  const [deleting, setDeleting] = useState<FinanceTransaction>();
  const del = useDeleteTransaction();

  return {
    edit: setEditing,
    remove: (txn) => {
      if (seriesRole(txn) === "single") del.mutate({ id: txn.id }, { onSuccess: () => onRemoved?.(txn.id) });
      else setDeleting(txn);
    },
    dialogs: (
      <>
        {editing && <TransactionModal editing={editing} onClose={() => setEditing(undefined)} />}
        {deleting && (
          <DeleteTransactionModal
            txn={deleting}
            isPending={del.isPending}
            onConfirm={(scope) => del.mutate({ id: deleting.id, scope }, { onSuccess: () => { onRemoved?.(deleting.id); setDeleting(undefined); } })}
            onClose={() => setDeleting(undefined)}
          />
        )}
      </>
    ),
  };
}
