import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { listAlerts, createAlert, updateAlert, deleteAlert } from "@/lib/alerts-api";
import { apiErrorMessage } from "@/lib/api-error";

export function useAlerts() {
  return useQuery({ queryKey: ["alerts"], queryFn: listAlerts, staleTime: 30_000 });
}

function useAlertMutation<Input>(mutationFn: (input: Input) => Promise<unknown>, done: string | null, failed: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      if (done) toast.success(done);
      queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, failed)),
  });
}

export const useCreateAlert = () => useAlertMutation(createAlert, "Aviso criado.", "Não foi possível criar o aviso.");
export const useUpdateAlert = () =>
  useAlertMutation(({ id, input }: { id: string; input: Parameters<typeof updateAlert>[1] }) => updateAlert(id, input), null, "Não foi possível mudar o aviso.");
export const useDeleteAlert = () => useAlertMutation(deleteAlert, "Aviso removido.", "Não foi possível remover o aviso.");
