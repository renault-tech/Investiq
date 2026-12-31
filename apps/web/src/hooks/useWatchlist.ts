"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/api-error";
import { listWatchlist, addToWatchlist, removeFromWatchlist } from "@/lib/watchlist-api";

export function useWatchlist() {
  return useQuery({ queryKey: ["watchlist"], queryFn: listWatchlist, staleTime: 30_000 });
}

export function useAddToWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: addToWatchlist,
    onSuccess: (item) => {
      toast.success(`Você passou a acompanhar ${item.ticker}.`);
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Não foi possível acompanhar este ativo.")),
  });
}

export function useRemoveFromWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeFromWatchlist,
    onSuccess: () => {
      toast.success("Você deixou de acompanhar este ativo.");
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Não foi possível remover da lista.")),
  });
}
