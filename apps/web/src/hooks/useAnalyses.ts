import { useQuery } from "@tanstack/react-query";
import { getAnalysis, listAnalyses } from "@/lib/analysis-api";

export function useAnalyses(portfolioId: string | null) {
  return useQuery({ queryKey: ["analyses", portfolioId], queryFn: () => listAnalyses(portfolioId!), enabled: Boolean(portfolioId) });
}

export function useAnalysis(analysisId: string | null) {
  return useQuery({ queryKey: ["analysis", analysisId], queryFn: () => getAnalysis(analysisId!), enabled: Boolean(analysisId) });
}
