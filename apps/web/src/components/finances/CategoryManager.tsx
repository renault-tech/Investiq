"use client";

import { useState } from "react";
import { Archive, Plus, RotateCcw } from "lucide-react";
import type { FinanceCategory } from "@/lib/finance-api";
import { useCreateCategory, useDeleteCategory, useUpdateCategory } from "@/hooks/useFinance";
import { Button } from "@/components/ui/Button";
import { Menu, MenuItem } from "@/components/ui/Menu";
import { Modal } from "@/components/ui/Modal";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";

type Kind = FinanceCategory["category_type"];
type Group = NonNullable<FinanceCategory["budget_group"]>;

const COLORS = ["#2563EB", "#0891B2", "#0D9488", "#059669", "#65A30D", "#D97706", "#B45309", "#E11D48", "#DB2777", "#7C3AED", "#475569", "#94A3B8"];
const GROUPS: { value: Group | ""; label: string }[] = [
  { value: "", label: "Sem grupo" },
  { value: "needs", label: "Necessidade" },
  { value: "wants", label: "Desejo" },
  { value: "savings", label: "Guardar" },
];

function ColorPicker({ value, onChange, name }: { value: string; onChange: (color: string) => void; name: string }) {
  return (
    <Menu align="start" width={196} trigger={
      <button type="button" aria-label={`Cor de ${name}`} className="w-9 h-9 flex items-center justify-center rounded-[9px] hover:bg-[var(--surface-3)] flex-shrink-0">
        <span className="w-4 h-4 rounded-full" style={{ background: value }} />
      </button>
    }>
      <div className="grid grid-cols-4 gap-1">
        {COLORS.map((c) => (
          <MenuItem key={c} onSelect={() => onChange(c)}>
            <span className="sr-only">{c}</span>
            <span className={`block w-5 h-5 rounded-full mx-auto ${c.toLowerCase() === value.toLowerCase() ? "ring-2 ring-offset-2 ring-[var(--text-primary)] ring-offset-[var(--surface)]" : ""}`} style={{ background: c }} />
          </MenuItem>
        ))}
      </div>
    </Menu>
  );
}

function Row({ category }: { category: FinanceCategory }) {
  const update = useUpdateCategory();
  const archive = useDeleteCategory();
  const [name, setName] = useState(category.name);
  const save = (input: Partial<FinanceCategory>) => update.mutate({ id: category.id, input });
  const rename = () => {
    const next = name.trim();
    if (!next) setName(category.name);
    else if (next !== category.name) save({ name: next });
  };
  return (
    <li className="flex items-center gap-1.5 py-1">
      <ColorPicker name={category.name} value={category.color ?? "#94A3B8"} onChange={(color) => save({ color })} />
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={rename}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        maxLength={100}
        aria-label={`Nome da categoria ${category.name}`}
        className="flex-1 min-w-0 h-9 px-2 rounded-[9px] bg-transparent border border-transparent text-[13.5px] hover:border-[var(--border)] focus:border-[var(--accent)] outline-none"
      />
      {category.category_type === "expense" && (
        <div className="w-[136px] flex-shrink-0">
          <Select ariaLabel={`Grupo de ${category.name}`} size="sm" align="end" value={category.budget_group ?? ""} onChange={(v) => save({ budget_group: (v || null) as Group | null })} options={GROUPS} />
        </div>
      )}
      <button onClick={() => archive.mutate(category.id)} aria-label={`Arquivar ${category.name}`} title="Arquivar" className="w-9 h-9 flex items-center justify-center rounded-[9px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] flex-shrink-0">
        <Archive size={15} />
      </button>
    </li>
  );
}

export function CategoryManager({ categories, onClose }: { categories: FinanceCategory[]; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>("expense");
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const create = useCreateCategory();
  const update = useUpdateCategory();

  const mine = categories.filter((c) => c.category_type === kind).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const archived = mine.filter((c) => !c.is_active);

  return (
    <Modal title="Categorias" description="O nome e a cor valem para todos os lançamentos, inclusive os antigos." maxWidth="lg" onClose={onClose}>
      <Segmented block ariaLabel="Tipo de categoria" value={kind} onChange={setKind} options={[{ value: "expense", label: "Despesas" }, { value: "income", label: "Receitas" }]} />

      <form
        className="flex items-center gap-2 mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate({ name: name.trim(), category_type: kind, color }, { onSuccess: () => setName("") });
        }}
      >
        <ColorPicker name="nova categoria" value={color} onChange={setColor} />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova categoria" aria-label="Nome da nova categoria" maxLength={100} className="field flex-1" />
        <Button type="submit" disabled={!name.trim()} loading={create.isPending}><Plus size={15} /> Criar</Button>
      </form>

      {kind === "expense" && <p className="mt-4 text-[12.5px] text-[var(--text-secondary)]">O grupo diz onde a categoria entra na regra 50/30/20.</p>}
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {mine.filter((c) => c.is_active).map((c) => <Row key={c.id} category={c} />)}
      </ul>

      {archived.length > 0 && (
        <details className="mt-4 text-[13px]">
          <summary className="cursor-pointer min-h-8 text-[var(--text-secondary)]">Arquivadas ({archived.length})</summary>
          <ul className="mt-1">
            {archived.map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-1">
                <span className="w-2.5 h-2.5 rounded-full ml-3 mr-1" style={{ background: c.color ?? "var(--text-muted)" }} aria-hidden />
                <span className="flex-1 text-[var(--text-secondary)]">{c.name}</span>
                <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: c.id, input: { is_active: true } })}><RotateCcw size={14} /> Usar de novo</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Modal>
  );
}
