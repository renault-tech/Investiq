"use client";

import { Plus } from "lucide-react";
import { Button } from "./Button";

/** Faixa do modo de personalização: devolve cards ocultos e refaz o padrão. */
export function CustomizeBar({ hidden, onRestore, onReset }: { hidden: { id: string; label: string }[]; onRestore: (id: string) => void; onReset: () => void }) {
  return (
    <div className="flex items-center gap-2 flex-wrap px-4 py-2.5 rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--card)] text-[13px]">
      <span className="mr-2 text-[var(--text-secondary)]">Arraste os cards para mudar de lugar. No canto de cada um você ajusta a largura ou oculta.</span>
      {hidden.map((c) => (
        <Button key={c.id} size="sm" variant="secondary" onClick={() => onRestore(c.id)}><Plus size={14} /> {c.label}</Button>
      ))}
      <Button size="sm" variant="ghost" className="ml-auto" onClick={onReset}>Voltar ao padrão</Button>
    </div>
  );
}
