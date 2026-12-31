"use client";

import { useQuery } from "@tanstack/react-query";
import { listPortfolios } from "@/lib/portfolio-api";
import { Select } from "@/components/ui/Select";

interface PortfolioSelectorProps {
  activeId: string | null;
  onChange: (id: string) => void;
}

export function PortfolioSelector({ activeId, onChange }: PortfolioSelectorProps) {
  const { data: portfolios = [], isLoading } = useQuery({
    queryKey: ["portfolios"],
    queryFn: listPortfolios,
  });

  return (
    <div className="mb-6">
      <label className="block text-xs font-medium text-[var(--text-muted)] mb-2">
        Carteira para análise
      </label>
      <Select
        disabled={isLoading || portfolios.length === 0}
        value={activeId || ""}
        onChange={onChange}
        options={[
          { value: "", label: isLoading ? "Carregando..." : "Selecione uma carteira", disabled: true },
          ...portfolios.map((p) => ({ value: p.id, label: p.name })),
        ]}
      />
    </div>
  );
}
