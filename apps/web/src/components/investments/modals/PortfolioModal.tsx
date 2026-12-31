"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidatePortfolios } from "@/hooks/usePositionActions";
import { apiErrorMessage } from "@/lib/api-error";
import { createPortfolio, updatePortfolio, type Portfolio } from "@/lib/portfolio-api";
import { HolderSelect } from "@/components/finances/HolderSelect";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";

export function PortfolioModal({ portfolio, onCreated, onClose }: { portfolio?: Portfolio; onCreated?: (id: string) => void; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(portfolio?.name ?? "");
  const [description, setDescription] = useState(portfolio?.description ?? "");
  const [holder, setHolder] = useState(portfolio?.holder ?? "");

  const save = useMutation({
    mutationFn: async () => {
      if (portfolio) await updatePortfolio(portfolio.id, { name: name.trim(), description: description.trim(), holder: holder || null });
      else onCreated?.((await createPortfolio({ name: name.trim(), description: description.trim() || undefined, currency: "BRL", holder: holder || undefined })).id);
    },
    onSuccess: () => {
      invalidatePortfolios(queryClient);
      toast.success(portfolio ? "Carteira atualizada." : "Carteira criada.");
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Não foi possível salvar a carteira.")),
  });

  return (
    <Modal
      title={portfolio ? "Editar carteira" : "Nova carteira"}
      onClose={onClose}
      maxWidth="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="portfolio-form" disabled={!name.trim()} loading={save.isPending}>{portfolio ? "Salvar" : "Criar carteira"}</Button>
        </>
      }
    >
      <form id="portfolio-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate(); }}>
        <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} placeholder="Longo prazo" maxLength={80} autoFocus />
        <Input label="Descrição" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Opcional" maxLength={200} />
        <HolderSelect value={holder} onChange={setHolder} />
      </form>
    </Modal>
  );
}
