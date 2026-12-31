import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getSettings, patchSettings, updateApiKeys, SettingsPatch, ApiKeysUpdate, UserSettings } from "@/lib/settings-api";

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
    staleTime: 60_000,
  });
}

/** O controle muda na hora e volta atrás se o servidor recusar. */
export function usePatchSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SettingsPatch) => patchSettings(input),
    onMutate: (input) => {
      const previous = queryClient.getQueryData<UserSettings>(["settings"]);
      if (previous) queryClient.setQueryData(["settings"], { ...previous, ...input });
      return { previous };
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["settings"], data);
    },
    onError: (_err, _input, context) => {
      queryClient.setQueryData(["settings"], context?.previous);
      toast.error("Não foi possível salvar. Tente de novo.");
    },
  });
}

export function useUpdateApiKeys() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ApiKeysUpdate) => updateApiKeys(input),
    onSuccess: (data) => {
      queryClient.setQueryData(["settings"], data);
      toast.success("Chave salva.");
    },
    onError: () => toast.error("Não foi possível salvar a chave. Tente de novo."),
  });
}
