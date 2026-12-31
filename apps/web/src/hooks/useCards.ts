import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/api-error";
import { useInvalidateFinance } from "./useFinance";
import {
  listCards,
  createCard,
  updateCard,
  deleteCard,
  listInvoices,
  getInvoice,
  uploadInvoice,
  updateInvoiceItem,
  confirmInvoice,
  deleteInvoice,
  getInvoiceAnalytics,
  getCardsOverview,
  getBill,
  payBill,
  undoBillPayment,
  previewPurchase,
  CardInput,
  InvoiceItemInput,
  PayBillInput,
} from "@/lib/cards-api";

/** A Central de Ações lista faturas em revisão e os lançamentos sem
 * categoria dentro delas — subir, confirmar ou excluir uma fatura (ou o
 * cartão inteiro, que cascateia as faturas), e categorizar um item, mudam o
 * inbox. Sem isto o badge fica contando pendência que já foi resolvida. */
function useInvalidateActions() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["actions"] });
}

export function useCards() {
  return useQuery({ queryKey: ["cards"], queryFn: listCards, staleTime: 5 * 60_000 });
}

export function useInvoices(cardId: string | null) {
  return useQuery({
    queryKey: ["cards", cardId, "invoices"],
    queryFn: () => listInvoices(cardId as string),
    enabled: cardId !== null,
    staleTime: 30_000,
  });
}

/** Situação de todos os cartões: limite, fatura aberta, a pagar e parcelas
 *  futuras. Uma chamada só, montada no servidor a partir das compras. */
export function useCardsOverview() {
  return useQuery({ queryKey: ["cards", "overview"], queryFn: getCardsOverview, staleTime: 30_000 });
}

export function useBill(cardId: string | null, month: string | null) {
  return useQuery({
    queryKey: ["cards", cardId, "bill", month],
    queryFn: () => getBill(cardId as string, month as string),
    enabled: cardId !== null && month !== null,
    staleTime: 30_000,
    placeholderData: (previous) => (previous?.card_id === cardId ? previous : undefined),
  });
}

export function usePurchasePreview(cardId: string | null, date: string) {
  return useQuery({
    queryKey: ["cards", cardId, "preview", date],
    queryFn: () => previewPurchase(cardId as string, date),
    enabled: !!cardId && !!date,
    staleTime: 60 * 60_000,
  });
}

export function useUndoBillPayment() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: undoBillPayment,
    onSuccess: () => {
      toast.success("Pagamento desfeito.");
      invalidate();
    },
    onError: (e) => toast.error(apiErrorMessage(e, "Não foi possível desfazer o pagamento.")),
  });
}

export function usePayBill() {
  const invalidate = useInvalidateFinance();
  const undo = useUndoBillPayment();
  return useMutation({
    mutationFn: ({ cardId, month, input }: { cardId: string; month: string; input: PayBillInput }) =>
      payBill(cardId, month, input),
    onSuccess: (bill) => {
      invalidate();
      const payment = [...bill.payments].sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? ""))[0];
      toast.success(bill.remaining > 0 ? "Pagamento parcial registrado" : "Fatura paga", {
        duration: 8000,
        action: payment && { label: "Desfazer", onClick: () => undo.mutate(payment.id) },
      });
    },
    onError: (e) => toast.error(apiErrorMessage(e, "Não foi possível registrar o pagamento.")),
  });
}

export function useInvoiceDetail(invoiceId: string | null) {
  return useQuery({
    queryKey: ["cards", "invoice", invoiceId],
    queryFn: () => getInvoice(invoiceId as string),
    enabled: invoiceId !== null,
    staleTime: 10_000,
  });
}

export function useCreateCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CardInput) => createCard(input),
    onSuccess: () => {
      toast.success("Cartão cadastrado.");
      queryClient.invalidateQueries({ queryKey: ["cards"] });
    },
    onError: () => toast.error("Não foi possível cadastrar o cartão."),
  });
}

export function useUpdateCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<CardInput> }) => updateCard(id, input),
    onSuccess: () => {
      toast.success("Cartão atualizado.");
      queryClient.invalidateQueries({ queryKey: ["cards"] });
    },
    onError: () => toast.error("Não foi possível atualizar o cartão."),
  });
}

export function useDeleteCard() {
  const queryClient = useQueryClient();
  const invalidateActions = useInvalidateActions();
  return useMutation({
    mutationFn: (id: string) => deleteCard(id),
    onSuccess: () => {
      toast.success("Cartão removido.");
      queryClient.invalidateQueries({ queryKey: ["cards"] });
      invalidateActions();
    },
    onError: () => toast.error("Não foi possível remover o cartão."),
  });
}

export function useUploadInvoice(cardId: string | null) {
  const queryClient = useQueryClient();
  const invalidateActions = useInvalidateActions();
  return useMutation({
    mutationFn: ({ referenceMonth, file }: { referenceMonth: string; file: File }) =>
      uploadInvoice(cardId as string, referenceMonth, file),
    onSuccess: (invoice) => {
      queryClient.invalidateQueries({ queryKey: ["cards"] });
      invalidateActions();
      if (invoice.status === "failed") {
        toast.error(invoice.error_message ?? "Não foi possível ler a fatura.");
      } else {
        toast.success("Fatura lida. Confira as compras antes de confirmar.");
      }
    },
    onError: (err: unknown) => {
      toast.error(apiErrorMessage(err, "Não foi possível enviar a fatura."));
    },
  });
}

export function useUpdateInvoiceItem(invoiceId: string | null) {
  const queryClient = useQueryClient();
  const invalidateActions = useInvalidateActions();
  return useMutation({
    mutationFn: ({ itemId, input }: { itemId: string; input: InvoiceItemInput }) =>
      updateInvoiceItem(invoiceId as string, itemId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cards", "invoice", invoiceId] });
      invalidateActions();
    },
    onError: () => toast.error("Não foi possível atualizar a compra."),
  });
}

export function useConfirmInvoice() {
  const queryClient = useQueryClient();
  const invalidateActions = useInvalidateActions();
  return useMutation({
    mutationFn: (invoiceId: string) => confirmInvoice(invoiceId),
    onSuccess: () => {
      toast.success("Fatura importada. As compras já estão lançadas.");
      queryClient.invalidateQueries({ queryKey: ["cards"] });
      queryClient.invalidateQueries({ queryKey: ["finance"] });
      invalidateActions();
    },
    onError: () => toast.error("Não foi possível confirmar a fatura."),
  });
}

export function useDeleteInvoice() {
  const queryClient = useQueryClient();
  const invalidateActions = useInvalidateActions();
  return useMutation({
    mutationFn: (invoiceId: string) => deleteInvoice(invoiceId),
    onSuccess: () => {
      toast.success("Importação descartada.");
      queryClient.invalidateQueries({ queryKey: ["cards"] });
      invalidateActions();
    },
    onError: () => toast.error("Não foi possível descartar a importação."),
  });
}

export function useInvoiceAnalytics(invoiceId: string | null) {
  return useQuery({
    queryKey: ["cards", "invoice", invoiceId, "analytics"],
    queryFn: () => getInvoiceAnalytics(invoiceId as string),
    enabled: invoiceId !== null,
    staleTime: 30_000,
  });
}
