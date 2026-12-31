"use client";

import { ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { Popover } from "radix-ui";
import { Check, ChevronDown, Plus, Search } from "lucide-react";
import { Field } from "./Field";

export interface SelectOption {
  value: string;
  label: string;
  /** Linha de apoio: saldo da conta, titular do cartão… */
  hint?: string;
  /** Bolinha de cor (categoria, conta). */
  color?: string | null;
  icon?: ReactNode;
  group?: string;
  disabled?: boolean;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  placeholder?: string;
  /** Rótulo para leitor de tela quando não há `label` visível. */
  ariaLabel?: string;
  id?: string;
  /** Aparece sozinha quando a lista passa de 8 itens. */
  searchable?: boolean;
  /** Oferece "Criar <texto digitado>" quando nada bate com a busca. */
  onCreate?: (text: string) => void;
  size?: "md" | "sm";
  disabled?: boolean;
  className?: string;
  align?: "start" | "end";
}

const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Lista suspensa própria: igual nos dois temas, com busca, cor, linha de apoio
 *  e teclado completo (setas, Home/End, Enter, Esc e digitar para achar).
 *
 *  Substitui o <select> nativo, cuja lista é desenhada pelo sistema e não
 *  acompanhava o tema escuro. */
export function Select({
  value, onChange, options, label, hint, error, placeholder = "Selecione", ariaLabel, id,
  searchable, onCreate, size = "md", disabled, className = "", align = "start",
}: SelectProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const listId = `${fieldId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const selected = options.find((o) => o.value === value);
  const showSearch = searchable ?? (options.length > 8 || !!onCreate);

  const visible = useMemo(() => {
    const q = normalize(query.trim());
    return q ? options.filter((o) => normalize(`${o.label} ${o.hint ?? ""} ${o.group ?? ""}`).includes(q)) : options;
  }, [options, query]);
  const canCreate = !!onCreate && query.trim().length > 1 &&
    !options.some((o) => normalize(o.label) === normalize(query.trim()));
  const count = visible.length + (canCreate ? 1 : 0);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function openChange(next: boolean) {
    setOpen(next);
    if (next) {
      setQuery("");
      setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    }
  }

  function pick(index: number) {
    if (index === visible.length && canCreate) {
      onCreate?.(query.trim());
      setOpen(false);
      return;
    }
    const option = visible[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    setOpen(false);
  }

  function step(from: number, delta: number) {
    let next = from;
    for (let i = 0; i < count; i++) {
      next = (next + delta + count) % count;
      if (!visible[next]?.disabled) return next;
    }
    return from;
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => step(a, 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => step(a, -1)); }
    else if (e.key === "Home" && !showSearch) { e.preventDefault(); setActive(0); }
    else if (e.key === "End" && !showSearch) { e.preventDefault(); setActive(count - 1); }
    else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); pick(active); }
    else if (!showSearch && e.key.length === 1) {
      // Sem campo de busca, digitar pula para o item — como no select nativo.
      const now = Date.now();
      typed.current = { text: now - typed.current.at < 700 ? typed.current.text + e.key : e.key, at: now };
      const found = visible.findIndex((o) => normalize(o.label).startsWith(normalize(typed.current.text)));
      if (found >= 0) setActive(found);
    }
  }

  const activeId = count > 0 ? `${listId}-${active}` : undefined;

  const trigger = (
    <Popover.Root open={open} onOpenChange={openChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          id={fieldId}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-haspopup="listbox"
          aria-label={ariaLabel}
          aria-invalid={!!error}
          disabled={disabled}
          onKeyDown={(e) => {
            if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); openChange(true); }
          }}
          className={size === "sm"
            ? "inline-flex max-w-full items-center gap-2 h-9 pl-3 pr-2 rounded-[10px] border border-[var(--border)] bg-[var(--control)] text-[13px] text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
            : "field flex items-center gap-2 text-left"}
        >
          {selected?.icon ?? (selected?.color && <Dot color={selected.color} />)}
          <span className={`flex-1 min-w-0 truncate ${selected ? "" : "text-[var(--text-muted)]"}`}>
            {selected?.label ?? placeholder}
          </span>
          {size === "md" && selected?.hint && (
            <span className="hidden sm:block text-[12px] text-[var(--text-muted)] truncate max-w-[45%]">{selected.hint}</span>
          )}
          <ChevronDown size={15} aria-hidden className={`flex-shrink-0 text-[var(--text-muted)] transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align={align}
          sideOffset={6}
          collisionPadding={10}
          onKeyDown={onKeyDown}
          onOpenAutoFocus={(e) => {
            if (showSearch) return;
            e.preventDefault();
            listRef.current?.focus();
          }}
          className="glass-pop animate-pop z-[80] rounded-[14px] p-1.5 min-w-[max(var(--radix-popover-trigger-width),200px)] max-w-[min(420px,calc(100vw-20px))] outline-none"
        >
          {showSearch && (
            <div className="flex items-center gap-2 px-2.5 mb-1 border-b border-[var(--border)]">
              <Search size={14} aria-hidden className="text-[var(--text-muted)] flex-shrink-0" />
              <input
                autoFocus
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                placeholder={onCreate ? "Buscar ou criar" : "Buscar"}
                aria-label="Buscar na lista"
                role="combobox"
                aria-expanded
                aria-controls={listId}
                aria-activedescendant={activeId}
                className="w-full h-10 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
          )}
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-label={ariaLabel ?? (typeof label === "string" ? label : undefined)}
            aria-activedescendant={activeId}
            className="max-h-[min(320px,calc(var(--radix-popover-content-available-height)-60px))] overflow-y-auto outline-none"
          >
            {visible.map((option, index) => {
              const isSelected = option.value === value;
              const newGroup = option.group && option.group !== visible[index - 1]?.group;
              return (
                <div key={option.value}>
                  {newGroup && (
                    <div className="px-2.5 pt-2.5 pb-1 text-[11.5px] font-medium text-[var(--text-muted)]">{option.group}</div>
                  )}
                  <div
                    id={`${listId}-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled}
                    onPointerMove={() => setActive(index)}
                    onClick={() => pick(index)}
                    className={`flex items-center gap-2.5 min-h-10 px-2.5 py-1.5 rounded-[9px] text-[13.5px] text-[var(--text-primary)] cursor-pointer ${
                      option.disabled ? "opacity-45 cursor-not-allowed" : ""} ${
                      index === active ? "bg-[var(--surface-3)]" : ""}`}
                  >
                    {option.icon ?? (option.color && <Dot color={option.color} />)}
                    <span className="flex-1 min-w-0">
                      <span className={`block truncate ${isSelected ? "font-medium" : ""}`}>{option.label}</span>
                      {option.hint && <span className="block truncate text-[12px] text-[var(--text-muted)]">{option.hint}</span>}
                    </span>
                    {isSelected && <Check size={15} aria-hidden className="flex-shrink-0 text-[var(--accent)]" />}
                  </div>
                </div>
              );
            })}
            {canCreate && (
              <div
                id={`${listId}-${visible.length}`}
                data-index={visible.length}
                role="option"
                aria-selected={false}
                onPointerMove={() => setActive(visible.length)}
                onClick={() => pick(visible.length)}
                className={`flex items-center gap-2.5 min-h-10 px-2.5 rounded-[9px] text-[13.5px] text-[var(--text-primary)] cursor-pointer text-[var(--accent)] ${
                  active === visible.length ? "bg-[var(--surface-3)]" : ""}`}
              >
                <Plus size={15} aria-hidden /> Criar “{query.trim()}”
              </div>
            )}
            {count === 0 && <p className="px-2.5 py-4 text-[13px] text-[var(--text-muted)]">Nada com esse nome.</p>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );

  if (size === "sm" && !label) return <span className={`inline-flex min-w-0 ${className}`}>{trigger}</span>;
  return <Field id={fieldId} label={label} hint={hint} error={error} className={className}>{trigger}</Field>;
}

function Dot({ color }: { color: string }) {
  return <span aria-hidden className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />;
}
