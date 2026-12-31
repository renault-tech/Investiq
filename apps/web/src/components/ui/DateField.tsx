"use client";

import { ReactNode, useEffect, useId, useState } from "react";
import { Popover } from "radix-ui";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Field } from "./Field";
import { MONTHS, addMonths, formatBR, fromISODate, parseBRDate, toISODate, todayISO } from "@/lib/dates";

interface DateFieldProps {
  /** "AAAA-MM-DD" ou vazio. */
  value: string;
  onChange: (value: string) => void;
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  id?: string;
  min?: string;
  max?: string;
  placeholder?: string;
  /** Permite apagar a data (campo opcional). */
  clearable?: boolean;
}

/** Data digitável ("5/1", "05012027", "5") com calendário ao lado. */
export function DateField({ value, onChange, label, hint, error, id, min, max, placeholder = "dd/mm/aaaa", clearable }: DateFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const [text, setText] = useState(value ? formatBR(value) : "");
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState((value || todayISO()).slice(0, 7));

  useEffect(() => { setText(value ? formatBR(value) : ""); }, [value]);

  function commit() {
    if (!text.trim()) {
      if (clearable) onChange("");
      else setText(value ? formatBR(value) : "");
      return;
    }
    const parsed = parseBRDate(text);
    if (parsed && (!min || parsed >= min) && (!max || parsed <= max)) onChange(parsed);
    setText(parsed && (!min || parsed >= min) && (!max || parsed <= max) ? formatBR(parsed) : value ? formatBR(value) : "");
  }

  const [y, m] = month.split("-").map(Number);
  const firstWeekday = new Date(y, m - 1, 1).getDay();
  const days = Array.from({ length: 42 }, (_, i) => toISODate(new Date(y, m - 1, 1 - firstWeekday + i)));
  const weeks = days.slice(35).some((d) => d.startsWith(month)) ? 42 : 35;
  const today = todayISO();

  return (
    <Field id={fieldId} label={label} hint={hint} error={error}>
      <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); if (o) setMonth((value || today).slice(0, 7)); }}>
        <Popover.Anchor asChild>
          <div className="relative">
            <input
              id={fieldId}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); } }}
              inputMode="numeric"
              autoComplete="off"
              placeholder={placeholder}
              aria-invalid={!!error}
              className="field pr-11 tabular-nums"
            />
            <Popover.Trigger asChild>
              <button type="button" aria-label="Abrir calendário" className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-[8px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]">
                <CalendarDays size={16} />
              </button>
            </Popover.Trigger>
          </div>
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content align="end" sideOffset={6} collisionPadding={10} className="glass-pop animate-pop z-[80] rounded-[14px] p-3 w-[292px] outline-none">
            <div className="flex items-center justify-between mb-2">
              <button type="button" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior" className="w-9 h-9 rounded-[9px] flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-3)]"><ChevronLeft size={16} /></button>
              <span aria-live="polite" className="text-[13.5px] font-medium">{MONTHS[m - 1]} de {y}</span>
              <button type="button" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês" className="w-9 h-9 rounded-[9px] flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-3)]"><ChevronRight size={16} /></button>
            </div>
            <div className="grid grid-cols-7 text-center text-[11.5px] text-[var(--text-muted)] mb-1" aria-hidden>
              {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {days.slice(0, weeks).map((iso) => {
                const blocked = (!!min && iso < min) || (!!max && iso > max);
                const isSelected = iso === value;
                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={blocked}
                    aria-pressed={isSelected}
                    aria-label={fromISODate(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}
                    onClick={() => { onChange(iso); setOpen(false); }}
                    className={`h-9 rounded-[9px] text-[13px] tabular-nums transition-colors disabled:opacity-30 ${
                      isSelected ? "bg-[var(--accent)] text-[var(--on-accent)] font-semibold"
                        : `hover:bg-[var(--surface-3)] ${iso.startsWith(month) ? "text-[var(--text-primary)]" : "text-[var(--text-muted)] opacity-60"} ${iso === today ? "ring-1 ring-inset ring-[var(--accent)]" : ""}`}`}
                  >
                    {Number(iso.slice(8))}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-between mt-2 pt-2 border-t border-[var(--border)]">
              <button type="button" onClick={() => { onChange(today); setOpen(false); }} className="h-8 px-2.5 rounded-[8px] text-[13px] font-medium text-[var(--accent)] hover:bg-[var(--surface-3)]">Hoje</button>
              {clearable && value && (
                <button type="button" onClick={() => { onChange(""); setOpen(false); }} className="h-8 px-2.5 rounded-[8px] text-[13px] text-[var(--text-secondary)] hover:bg-[var(--surface-3)]">Limpar</button>
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </Field>
  );
}
