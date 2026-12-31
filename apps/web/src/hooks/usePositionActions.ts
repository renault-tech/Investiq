"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/api-error";
import {
  listPositionTransactions,
  updatePosition,
  deletePosition,
  updateTransaction,
  deleteTransaction,
  type UpdatePositionInput,
  type UpdateTransactionInput,
} from "@/lib/portfolio-api";

export function usePositionTransactions(positionId: string | null) {
  return useQuery({
    queryKey: ["position-transactions", positionId],
    queryFn: () => listPositionTransactions(positionId!),
    enabled: Boolean(positionId),
  });
}

/** Um lançamento muda quantidade, preço médio, gráficos, proventos e a visão de
 *  todas as carteiras juntas: tudo o que vem de carteira é buscado de novo. */
export function invalidatePortfolios(queryClient: QueryClient) {
  queryClient.invalidateQueries({ predicate: ({ queryKey: [root] }) => typeof root === "string" && /^(portfolio|position-transactions|investment-transactions|onboarding)/.test(root) });
}

function useInvalidatePortfolio() {
  const queryClient = useQueryClient();
  return () => invalidatePortfolios(queryClient);
}

export function useUpdatePosition() {
  const invalidate = useInvalidatePortfolio();
  return useMutation({
    mutationFn: ({ positionId, input }: { positionId: string; input: UpdatePositionInput }) =>
      updatePosition(positionId, input),
    onSuccess: () => {
      toast.success("Ativo atualizado.");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Falha ao atualizar o ativo.")),
  });
}

export function useDeletePosition() {
  const invalidate = useInvalidatePortfolio();
  return useMutation({
    mutationFn: (positionId: string) => deletePosition(positionId),
    onSuccess: () => {
      toast.success("Ativo removido da carteira.");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Falha ao remover o ativo.")),
  });
}

export function useUpdateTransaction() {
  const invalidate = useInvalidatePortfolio();
  return useMutation({
    mutationFn: ({ transactionId, input }: { transactionId: string; input: UpdateTransactionInput }) =>
      updateTransaction(transactionId, input),
    onSuccess: () => {
      toast.success("Transação corrigida.");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Falha ao editar a transação.")),
  });
}

export function useDeleteTransaction() {
  const invalidate = useInvalidatePortfolio();
  return useMutation({
    mutationFn: (transactionId: string) => deleteTransaction(transactionId),
    onSuccess: () => {
      toast.success("Transação apagada.");
      invalidate();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Falha ao apagar a transação.")),
  });
}
