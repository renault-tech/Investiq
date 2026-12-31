import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  listGeneratedReports,
  downloadGeneratedReport,
  deleteGeneratedReport,
  quickGenerateReport,
  type GeneratedReport,
  type QuickReportType,
} from "@/lib/generated-reports-api";

export function useGeneratedReports() {
  return useQuery({ queryKey: ["generated-reports"], queryFn: listGeneratedReports, staleTime: 10_000 });
}

export function useQuickGenerateReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ type, params, fileName }: { type: QuickReportType; params: Record<string, string | number | undefined>; fileName: string }) =>
      quickGenerateReport(type, params, fileName),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["generated-reports"] });
      toast.success("Arquivo gerado.");
    },
    onError: () => toast.error("Não foi possível gerar o arquivo."),
  });
}

export function useDownloadGeneratedReport() {
  return useMutation({
    mutationFn: (report: GeneratedReport) => downloadGeneratedReport(report),
    onError: () => toast.error("Não foi possível baixar o arquivo."),
  });
}

export function useDeleteGeneratedReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteGeneratedReport(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["generated-reports"] });
      toast.success("Arquivo excluído.");
    },
    onError: () => toast.error("Não foi possível excluir o arquivo."),
  });
}
