import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  uploadStatement,
  getImportBatch,
  updateImportRow,
  confirmImportBatch,
  discardImportBatch,
  categorizeImportBatchWithAI,
  type ImportBatch,
  type ImportRowUpdateInput,
} from "@/lib/import-api";

/** A API devolve {code, message} em erros — extrai a mensagem em pt-BR para
 * o toast em vez de deixar o objeto vazar como texto. */
function errorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: { message?: string } } } })?.response
    ?.data?.detail;
  return detail?.message ?? fallback;
}

export function useImportBatch(batchId: string | null) {
  return useQuery({
    queryKey: ["finance", "import", batchId],
    queryFn: () => getImportBatch(batchId as string),
    enabled: batchId !== null,
  });
}

export function useUploadStatement() {
  return useMutation({
    mutationFn: ({ file, bankAccountId }: { file: File; bankAccountId?: string }) =>
      uploadStatement(file, bankAccountId),
    onError: (err) => toast.error(errorMessage(err, "Falha ao enviar o extrato.")),
  });
}

export function useUpdateImportRow(batchId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ rowId, input }: { rowId: string; input: ImportRowUpdateInput }) =>
      updateImportRow(rowId, input),
    // A lista pode ter centenas de linhas: troca só a que mudou, na hora.
    onMutate: async ({ rowId, input }) => {
      const key = ["finance", "import", batchId];
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<ImportBatch>(key);
      if (before) queryClient.setQueryData<ImportBatch>(key, { ...before, rows: before.rows.map((r) => (r.id === rowId ? { ...r, ...input } : r)) });
      return { before };
    },
    onError: (_err, _vars, context) => {
      if (context?.before) queryClient.setQueryData(["finance", "import", batchId], context.before);
      toast.error("Não deu para salvar essa mudança. Tente de novo.");
    },
  });
}

export function useConfirmImportBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) => confirmImportBatch(batchId),
    onSuccess: (result) => {
      const n = result.created;
      toast.success(`${n} ${n === 1 ? "lançamento importado" : "lançamentos importados"}.${result.skipped > 0 ? ` ${result.skipped} ${result.skipped === 1 ? "ficou" : "ficaram"} de fora.` : ""}`);
      queryClient.invalidateQueries({ queryKey: ["finance"] });
    },
    onError: (err) => toast.error(errorMessage(err, "Falha ao confirmar a importação.")),
  });
}

export function useCategorizeImportBatchWithAI() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) => categorizeImportBatchWithAI(batchId),
    onSuccess: (batch) => {
      queryClient.setQueryData(["finance", "import", batch.id], batch);
      toast.success("Categorias sugeridas. Confira antes de importar.");
    },
    onError: (err) => toast.error(errorMessage(err, "Falha ao sugerir categorias com IA.")),
  });
}

export function useDiscardImportBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) => discardImportBatch(batchId),
    onSuccess: () => {
      toast.success("Importação descartada.");
      queryClient.invalidateQueries({ queryKey: ["finance", "import"] });
    },
    onError: () => toast.error("Falha ao descartar a importação."),
  });
}
