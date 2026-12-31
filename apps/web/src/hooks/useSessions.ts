import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { listSessions, revokeSession, revokeOtherSessions } from "@/lib/sessions-api";

export function useSessions() {
  return useQuery({ queryKey: ["auth", "sessions"], queryFn: listSessions, staleTime: 30_000 });
}

export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => revokeSession(sessionId),
    onSuccess: () => {
      toast.success("Aparelho desconectado.");
      queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
    },
    onError: () => toast.error("Não foi possível desconectar. Tente de novo."),
  });
}

export function useRevokeOtherSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => revokeOtherSessions(),
    onSuccess: ({ revoked_count }) => {
      toast.success(revoked_count === 1 ? "1 aparelho saiu da conta." : `${revoked_count} aparelhos saíram da conta.`);
      queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
    },
    onError: () => toast.error("Não foi possível desconectar. Tente de novo."),
  });
}
