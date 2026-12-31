import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/api-error";
import {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  listTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  restoreTransaction,
  payTransaction,
  unpayTransaction,
  getFinanceSummary,
  TransactionFilters,
  CreateTransactionInput,
  UpdateTransactionInput,
  FinanceCategory,
} from "@/lib/finance-api";

export function useCategories() {
  return useQuery({
    queryKey: ["finance", "categories"],
    queryFn: listCategories,
    staleTime: 5 * 60_000,
  });
}

export function useTransactions(filters: TransactionFilters) {
  return useQuery({
    queryKey: ["finance", "transactions", filters],
    queryFn: () => listTransactions(filters),
    staleTime: 30_000,
  });
}

/** Lista longa, página a página ("Carregar mais"). */
export function useTransactionPages(filters: Omit<TransactionFilters, "page">) {
  return useInfiniteQuery({
    queryKey: ["finance", "transactions", "pages", filters],
    queryFn: ({ pageParam }) => listTransactions({ ...filters, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.per_page < last.total ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useFinanceSummary(month: string, accountId?: string | null, holder?: string | null) {
  return useQuery({
    queryKey: ["finance", "summary", month, accountId, holder],
    queryFn: () => getFinanceSummary(month, { accountId, holder }),
    staleTime: 30_000,
  });
}

export function useInvalidateFinance() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["finance"] });
    // Compra no cartão muda fatura e limite.
    queryClient.invalidateQueries({ queryKey: ["cards"] });
    // A Central de Ações lista contas a vencer e vencidas em aberto — pagar,
    // criar, editar ou apagar um lançamento muda o inbox. Sem isto o badge
    // continuaria contando uma conta que o usuário acabou de quitar.
    queryClient.invalidateQueries({ queryKey: ["actions"] });
  };
}

export function useCreateTransaction() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (input: CreateTransactionInput) => createTransaction(input),
    onSuccess: () => {
      toast.success("Lançamento salvo.");
      invalidate();
    },
    onError: (e) => toast.error(apiErrorMessage(e, "Não foi possível salvar o lançamento.")),
  });
}

export function useUpdateTransaction() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ id, input, scope }: { id: string; input: UpdateTransactionInput; scope?: "one" | "future" }) =>
      updateTransaction(id, input, scope),
    onSuccess: () => {
      toast.success("Alterações salvas.");
      invalidate();
    },
    onError: (e) => toast.error(apiErrorMessage(e, "Não foi possível salvar as alterações.")),
  });
}

/** Marcar como pago é um clique, então desfazer também precisa ser. */
export function usePayTransaction() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (id: string) => payTransaction(id),
    onSuccess: (txn) => {
      invalidate();
      toast.success(txn.transaction_type === "income" ? "Marcado como recebido" : "Marcado como pago", {
        description: txn.description ?? undefined,
        action: {
          label: "Desfazer",
          onClick: () => { unpayTransaction(txn.id).then(invalidate, () => toast.error("Não foi possível desfazer.")); },
        },
      });
    },
    onError: (e) => toast.error(apiErrorMessage(e, "Não foi possível marcar como pago.")),
  });
}

export function useUnpayTransaction() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (id: string) => unpayTransaction(id),
    onSuccess: () => {
      toast.success("Voltou para pendente.");
      invalidate();
    },
    onError: (e) => toast.error(apiErrorMessage(e, "Não foi possível desfazer.")),
  });
}

/** Excluir um lançamento só não pede confirmação: some na hora e o aviso traz
 *  "Desfazer". Séries inteiras passam pelo diálogo de escopo antes. */
export function useDeleteTransaction() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ id, scope }: { id: string; scope?: "one" | "future" | "all" }) =>
      deleteTransaction(id, scope ?? "one"),
    onSuccess: (_data, { id, scope }) => {
      invalidate();
      if (scope && scope !== "one") {
        toast.success(scope === "all" ? "Série excluída." : "Lançamentos futuros excluídos.");
        return;
      }
      toast.success("Lançamento excluído", {
        duration: 8000,
        action: {
          label: "Desfazer",
          onClick: () => { restoreTransaction(id).then(invalidate, () => toast.error("Não foi possível desfazer.")); },
        },
      });
    },
    onError: (e) => toast.error(apiErrorMessage(e, "Não foi possível excluir.")),
  });
}

/** Várias linhas de uma vez, com um aviso só no fim. Vai de quatro em quatro
 *  para não despejar cem requisições juntas no servidor. */
export function useBulkTransactions() {
  const invalidate = useInvalidateFinance();
  const run = async (ids: string[], fn: (id: string) => Promise<unknown>) => {
    let failed = 0;
    for (let i = 0; i < ids.length; i += 4) {
      const results = await Promise.allSettled(ids.slice(i, i + 4).map(fn));
      failed += results.filter((r) => r.status === "rejected").length;
    }
    invalidate();
    return failed;
  };
  const report = (failed: number, total: number, done: string, undo?: () => void) => {
    if (failed === total) return toast.error("Nenhum lançamento foi alterado. Tente de novo.");
    toast.success(failed ? `${done}. ${failed} não ${failed === 1 ? "pôde" : "puderam"} ser alterados` : done, undo && {
      duration: 8000,
      action: { label: "Desfazer", onClick: undo },
    });
  };
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return {
    pay: async (ids: string[]) =>
      report(await run(ids, payTransaction), ids.length, count(ids.length, "marcado como pago", "marcados como pagos")),
    remove: async (ids: string[]) =>
      report(await run(ids, (id) => deleteTransaction(id, "one")), ids.length, count(ids.length, "lançamento excluído", "lançamentos excluídos"),
        () => { void run(ids, restoreTransaction); }),
    categorize: async (ids: string[], categoryId: string | null) =>
      report(await run(ids, (id) => updateTransaction(id, { category_id: categoryId }, "one")), ids.length, count(ids.length, "lançamento atualizado", "lançamentos atualizados")),
  };
}

export function useCreateCategory() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (input: { name: string; category_type: "income" | "expense"; color?: string; budget_group?: FinanceCategory["budget_group"] }) =>
      createCategory(input),
    onSuccess: () => {
      toast.success("Categoria criada.");
      invalidate();
    },
    onError: (e) => toast.error(apiErrorMessage(e, "Não foi possível criar a categoria.")),
  });
}

export function useUpdateCategory() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<FinanceCategory> }) =>
      updateCategory(id, input),
    onSuccess: invalidate,
    onError: () => toast.error("Não foi possível atualizar a categoria."),
  });
}

export function useDeleteCategory() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      toast.success("Categoria desativada.");
      invalidate();
    },
    onError: () => toast.error("Não foi possível remover a categoria."),
  });
}
