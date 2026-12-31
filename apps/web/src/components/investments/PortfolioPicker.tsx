"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { invalidatePortfolios } from "@/hooks/usePositionActions";
import { apiErrorMessage } from "@/lib/api-error";
import { CONSOLIDATED_ID, deletePortfolio, type Portfolio } from "@/lib/portfolio-api";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { Menu, MenuItem } from "@/components/ui/Menu";
import { PortfolioModal } from "./modals/PortfolioModal";

/** Escolha da carteira. As opções de renomear e excluir ficam num botão ao lado
 *  da carteira aberta: visível no celular, onde não existe "passar o mouse". */
export function PortfolioPicker({ portfolios, activeId, showAll, onChange }: {
  portfolios: Portfolio[];
  activeId: string | null;
  /** Mostra "Todas as carteiras". */
  showAll: boolean;
  onChange: (id: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Portfolio | null>(null);
  const [deleting, setDeleting] = useState<Portfolio | null>(null);
  const active = portfolios.find((p) => p.id === activeId) ?? null;

  const remove = useMutation({
    mutationFn: deletePortfolio,
    onSuccess: () => {
      invalidatePortfolios(queryClient);
      toast.success("Carteira excluída.");
      setDeleting(null);
      onChange(null);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Não foi possível excluir a carteira.")),
  });

  const chip = (selected: boolean) =>
    `inline-flex items-center h-10 px-3.5 rounded-[11px] border text-[13px] font-medium whitespace-nowrap transition-colors ${
      selected ? "border-[var(--accent)] bg-[var(--glow)] text-[var(--text-primary)]" : "border-[var(--border)] bg-[var(--control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"}`;

  return (
    <div className="flex items-center gap-2 min-w-0">
      <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] min-w-0" role="group" aria-label="Carteira">
        {showAll && <button type="button" aria-pressed={activeId === CONSOLIDATED_ID} onClick={() => onChange(CONSOLIDATED_ID)} className={chip(activeId === CONSOLIDATED_ID)}>Todas</button>}
        {portfolios.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === activeId} onClick={() => onChange(p.id)} className={chip(p.id === activeId)}>
            {p.name}{p.holder && <span className="ml-1.5 font-normal text-[var(--text-muted)]">{p.holder}</span>}
          </button>
        ))}
      </div>
      {active && (
        <Menu align="start" trigger={<button type="button" aria-label={`Opções da carteira ${active.name}`} className="w-10 h-10 flex-shrink-0 rounded-[11px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"><MoreHorizontal size={18} /></button>}>
          <MenuItem icon={Pencil} onSelect={() => setEditing(active)}>Editar carteira</MenuItem>
          <MenuItem icon={Trash2} danger onSelect={() => setDeleting(active)}>Excluir carteira</MenuItem>
        </Menu>
      )}
      {editing && <PortfolioModal portfolio={editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmModal
          title="Excluir carteira"
          message={<>A carteira <b className="text-[var(--text-primary)]">{deleting.name}</b> será apagada com todos os ativos e lançamentos dela. Não dá para desfazer.</>}
          confirmLabel="Excluir carteira"
          isPending={remove.isPending}
          onConfirm={() => remove.mutate(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
