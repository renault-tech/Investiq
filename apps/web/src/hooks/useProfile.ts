import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { getProfile, updateProfile } from "@/lib/auth-api";
import { useUserStore } from "@/store/useUserStore";

export function useUpdateProfile() {
  const setUser = useUserStore((s) => s.setUser);
  return useMutation({
    mutationFn: (fullName: string) => updateProfile(fullName),
    onSuccess: (user) => {
      setUser(user);
      toast.success("Nome atualizado.");
    },
    onError: () => toast.error("Não foi possível salvar o nome. Tente de novo."),
  });
}

/** Relê o usuário depois de mexer em algo que o cabeçalho e as telas mostram. */
export function useReloadProfile() {
  const setUser = useUserStore((s) => s.setUser);
  return async () => setUser(await getProfile());
}
