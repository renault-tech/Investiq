"use client";

import { Modal } from "@/components/ui/Modal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import type { FinanceTransaction } from "@/lib/finance-api";
import { formatDay } from "@/lib/dates";
import { displayName, seriesRole } from "@/lib/transactions";

export type DeleteScope = "one" | "future" | "all";

interface DeleteTransactionModalProps {
  txn: FinanceTransaction;
  isPending: boolean;
  onConfirm: (scope: DeleteScope) => void;
  onClose: () => void;
}

/** Excluir algo que se repete: cada desfecho é um botão com o próprio nome, em
 *  vez de uma sequência de "tem certeza?". */
export function DeleteTransactionModal({ txn, isPending, onConfirm, onClose }: DeleteTransactionModalProps) {
  const role = seriesRole(txn);
  const name = displayName(txn);

  if (role === "series") {
    return (
      <ConfirmModal
        title="Excluir recorrência"
        message={<>Este é o primeiro mês de <span className="font-medium text-[var(--text-primary)]">{name}</span>. Excluir por aqui apaga a repetição inteira, com os meses já pagos. Para só parar de repetir, exclua a partir do próximo mês.</>}
        confirmLabel="Excluir tudo"
        isPending={isPending}
        onConfirm={() => onConfirm("all")}
        onClose={onClose}
      />
    );
  }

  const no = txn.installment_no ?? 1;
  const total = txn.installment_total ?? 1;
  const remaining = total - no + 1;
  const options: { scope: DeleteScope; title: string; hint: string; danger?: boolean }[] =
    role === "installment"
      ? [
          { scope: "one", title: "Só esta parcela", hint: `As outras ${total - 1} continuam como estão.` },
          // Na primeira equivale à série toda; na última, a "só esta".
          ...(no > 1 && remaining > 1
            ? [{ scope: "future" as const, title: `Esta e as futuras (${remaining} parcelas)`, hint: `As ${no - 1} anteriores continuam.` }]
            : []),
          { scope: "all", title: `Toda a série (${total} parcelas)`, hint: "Inclui as já pagas.", danger: true },
        ]
      : [
          { scope: "one", title: "Só este mês", hint: "Os outros meses continuam se repetindo." },
          { scope: "future", title: "Este e os próximos", hint: `Para de repetir a partir de ${formatDay(txn.due_date)}. O histórico fica.` },
          { scope: "all", title: "Todos os meses", hint: "Apaga também o histórico já pago.", danger: true },
        ];

  return (
    <Modal
      title={role === "installment" ? "Excluir parcela" : "Excluir recorrência"}
      description={role === "installment" ? `${name}, parcela ${no} de ${total}` : name}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2">
        {options.map((o) => (
          <button
            key={o.scope}
            onClick={() => onConfirm(o.scope)}
            disabled={isPending}
            className="text-left px-4 py-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--danger)] transition-colors disabled:opacity-50"
          >
            <span className={`block text-[14px] font-medium ${o.danger ? "text-[var(--danger)]" : ""}`}>{o.title}</span>
            <span className="block text-[12.5px] text-[var(--text-muted)]">{o.hint}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
