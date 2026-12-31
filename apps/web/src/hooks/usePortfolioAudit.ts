"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidatePortfolios } from "@/hooks/usePositionActions";
import {
  getPortfolioAudit,
  repairPortfolioFx,
  type PortfolioAudit,
} from "@/lib/portfolio-api";

export function usePortfolioAudit(portfolioId: string | null) {
  return useQuery<PortfolioAudit>({
    queryKey: ["portfolio-audit", portfolioId],
    queryFn: () => getPortfolioAudit(portfolioId!),
    enabled: Boolean(portfolioId),
    staleTime: 60_000,
  });
}

export function useRepairPortfolioFx(portfolioId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => repairPortfolioFx(portfolioId!),
    onSuccess: (result) => {
      const fixed = result.transactions_repaired;
      toast.success(
        fixed > 0
          ? `${fixed === 1 ? "1 lançamento corrigido" : `${fixed} lançamentos corrigidos`} com o câmbio do dia de cada um.`
          : result.snapshots_cleared > 0 ? "Histórico do gráfico refeito." : "Nada a corrigir: câmbio e histórico já estavam certos."
      );
      invalidatePortfolios(queryClient);
    },
    onError: () => toast.error("Falha ao corrigir o câmbio das transações."),
  });
}
