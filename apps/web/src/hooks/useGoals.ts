import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/api-error";
import { contributeToGoal, createGoal, deleteGoal, listGoals, updateGoal, type CreateGoalInput, type Goal } from "@/lib/goals-api";
import { formatBRL } from "@/lib/money";

const KEY = ["finance", "goals"];

export function useGoals() {
  return useQuery({ queryKey: KEY, queryFn: listGoals, staleTime: 30_000 });
}

function useGoalMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>, done: (output: Output, input: Input) => string, failed: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (output, input) => {
      toast.success(done(output, input));
      queryClient.invalidateQueries({ queryKey: KEY });
      queryClient.invalidateQueries({ queryKey: ["onboarding"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, failed)),
  });
}

export const useSaveGoal = () =>
  useGoalMutation(({ id, ...input }: CreateGoalInput & { id?: string }) => (id ? updateGoal(id, input) : createGoal(input)), (goal, { id }) => (id ? "Meta atualizada." : `Meta "${goal.name}" criada.`), "Não foi possível salvar a meta.");

export const useDeleteGoal = () => useGoalMutation(deleteGoal, () => "Meta excluída.", "Não foi possível excluir a meta.");

export const useContributeToGoal = () =>
  useGoalMutation(
    ({ goal, amount }: { goal: Goal; amount: number }) => contributeToGoal(goal.id, amount),
    (goal, { amount }) => (amount < 0 ? `${formatBRL(-amount)} retirados de "${goal.name}".` : goal.is_complete ? `Meta "${goal.name}" concluída!` : `${formatBRL(amount)} guardados em "${goal.name}".`),
    "Não foi possível registrar."
  );
