"use client";

import { ReactNode, forwardRef, useEffect, useId, useRef, useState } from "react";
import { Field } from "./Field";
import { evaluateAmount, formatBRL, formatPlain } from "@/lib/money";

interface MoneyFieldProps {
  value: number | null;
  onChange: (value: number | null) => void;
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  id?: string;
  size?: "md" | "xl";
  tone?: string;
  autoFocus?: boolean;
  currency?: string;
  placeholder?: string;
  onEnter?: () => void;
}

/** Campo de dinheiro: digita livre ("1234,5", "1.234,50", "120+35"), formata ao
 *  sair e mostra o resultado quando há uma conta em andamento. */
export const MoneyField = forwardRef<HTMLInputElement, MoneyFieldProps>(function MoneyField(
  { value, onChange, label, hint, error, id, size = "md", tone, autoFocus, currency = "R$", placeholder = "0,00", onEnter },
  ref
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const [text, setText] = useState(value === null ? "" : formatPlain(value));
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) setText(value === null ? "" : formatPlain(value));
  }, [value]);

  const isSum = /\d\s*[+\-*/x×÷]/i.test(text);
  const partial = isSum ? evaluateAmount(text) : null;
  const xl = size === "xl";

  return (
    <Field id={fieldId} label={label} hint={partial !== null ? `= ${formatBRL(partial)}` : hint} error={error}>
      <div className={xl ? "flex items-baseline gap-2.5 border-b border-[var(--border-strong)] focus-within:border-[var(--accent)] transition-colors pb-1.5" : "relative"}>
        <span aria-hidden className={xl ? "text-[20px] text-[var(--text-muted)]" : "absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-[var(--text-muted)]"}>{currency}</span>
        <input
          ref={ref}
          id={fieldId}
          value={text}
          autoFocus={autoFocus}
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder}
          aria-invalid={!!error}
          onFocus={(e) => { editing.current = true; e.target.select(); }}
          onChange={(e) => {
            const next = e.target.value.replace(/[^\d.,+\-*/x×÷ ]/gi, "");
            setText(next);
            onChange(evaluateAmount(next));
          }}
          onBlur={() => {
            editing.current = false;
            const n = evaluateAmount(text);
            setText(n === null ? "" : formatPlain(n));
            onChange(n);
          }}
          onKeyDown={(e) => { if (e.key === "Enter" && onEnter) { e.preventDefault(); onEnter(); } }}
          style={tone ? { color: tone } : undefined}
          className={xl
            ? "w-full min-w-0 bg-transparent outline-none text-[38px] leading-tight font-semibold tracking-[-.03em] tabular-nums placeholder:text-[var(--text-muted)] placeholder:opacity-50"
            : "field pl-10 tabular-nums"}
        />
      </div>
    </Field>
  );
});
