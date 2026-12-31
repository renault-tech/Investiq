import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/api-error";
import {
  listAccounts,
  createAccount,
  updateAccount,
  archiveAccount,
  getAccountStatement,
  adjustAccountBalance,
  type AccountInput,
} from "@/lib/accounts-api";

export function useAccounts() {
  return useQuery({ queryKey: ["finance", "accounts"], queryFn: listAccounts, staleTime: 30_000 });
}

export function useAccountStatement(id: string | null, month: string) {
  return useQuery({
    queryKey: ["finance", "accounts", id, "statement", month],
    queryFn: () => getAccountStatement(id as string, month),
    enabled: id !== null,
    staleTime: 30_000,
    placeholderData: (previous) => (previous?.account.id === id ? previous : undefined),
  });
}

/** Saldo é derivado das transações, então qualquer lançamento muda as contas —
 * invalida o prefixo inteiro de finanças, não só a lista de contas. */
function useInvalidateAccounts() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["finance"] });
}

export function useCreateAccount() {
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: (input: AccountInput) => createAccount(input),
    onSuccess: () => {
      toast.success("Conta criada.");
      invalidate();
    },
    onError: (error: { response?: { status?: number } }) =>
      toast.error(
        error?.response?.status === 409
          ? "Já existe uma conta com esse nome."
          : "Não foi possível criar a conta."
      ),
  });
}

export function useUpdateAccount() {
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<AccountInput> }) =>
      updateAccount(id, input),
    onSuccess: () => {
      toast.success("Conta atualizada.");
      invalidate();
    },
    onError: () => toast.error("Não foi possível atualizar a conta."),
  });
}

export function useArchiveAccount() {
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: (id: string) => archiveAccount(id),
    onSuccess: () => {
      toast.success("Conta arquivada.");
      invalidate();
    },
    onError: () => toast.error("Não foi possível arquivar a conta."),
  });
}

export function useAdjustBalance() {
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: ({ id, balance }: { id: string; balance: number }) => adjustAccountBalance(id, balance),
    onSuccess: () => {
      toast.success("Saldo conferido com o banco.");
      invalidate();
    },
    onError: (e) => toast.error(apiErrorMessage(e, "Não foi possível ajustar o saldo.")),
  });
}
