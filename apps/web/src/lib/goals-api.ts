import { apiClient } from "./api-client";
import { coerceNumbers, coerceNumbersInList } from "./coerce";

export interface Goal {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  pct_complete: number;
  target_date: string | null;
  color: string | null;
  icon: string | null;
  is_archived: boolean;
  is_complete: boolean;
  created_at: string;
}

export interface CreateGoalInput {
  name: string;
  target_amount: number;
  target_date?: string | null;
  color?: string;
}

const GOAL_NUMERIC = ["target_amount", "current_amount", "pct_complete"] as const;

export async function listGoals(): Promise<Goal[]> {
  const res = await apiClient.get<Goal[]>("/finance/goals");
  return coerceNumbersInList(res.data, GOAL_NUMERIC);
}

export async function createGoal(input: CreateGoalInput): Promise<Goal> {
  const res = await apiClient.post<Goal>("/finance/goals", input);
  return coerceNumbers(res.data, GOAL_NUMERIC);
}

export async function updateGoal(goalId: string, input: Partial<CreateGoalInput> & { is_archived?: boolean }): Promise<Goal> {
  const res = await apiClient.put<Goal>(`/finance/goals/${goalId}`, input);
  return coerceNumbers(res.data, GOAL_NUMERIC);
}

export async function deleteGoal(goalId: string): Promise<void> {
  await apiClient.delete(`/finance/goals/${goalId}`);
}

export async function contributeToGoal(
  goalId: string,
  amount: number,
  note?: string
): Promise<Goal> {
  const res = await apiClient.post<Goal>(`/finance/goals/${goalId}/contributions`, { amount, note });
  return coerceNumbers(res.data, GOAL_NUMERIC);
}
