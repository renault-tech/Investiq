"use client";

import { ReactNode } from "react";

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode; ariaLabel?: string }[];
  ariaLabel: string;
  size?: "sm" | "md";
  /** Ocupa a largura toda, dividida por igual. */
  block?: boolean;
  className?: string;
}

/** Escolha única entre poucas opções, todas visíveis. */
export function Segmented<T extends string>({ value, onChange, options, ariaLabel, size = "sm", block, className = "" }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className={`${block ? "flex w-full" : "inline-flex"} gap-0.5 p-[3px] rounded-[11px] bg-[var(--surface-2)] border border-[var(--border)] ${className}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            aria-label={o.ariaLabel}
            onClick={() => onChange(o.value)}
            className={`${block ? "flex-1" : ""} ${size === "sm" ? "h-[30px] px-3 text-[12.5px]" : "h-9 px-4 text-[13.5px]"} rounded-[8px] font-medium whitespace-nowrap transition-colors ${
              active ? "bg-[var(--surface-3)] text-[var(--text-primary)] shadow-[inset_0_1px_0_var(--hairline)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
