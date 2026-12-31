"use client";

import { Search, X } from "lucide-react";

export function SearchField({ value, onChange, placeholder = "Buscar", ariaLabel, className = "" }: {
  value: string; onChange: (value: string) => void; placeholder?: string; ariaLabel: string; className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" aria-hidden />
      <input
        type="text"
        role="searchbox"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape" && value) { e.stopPropagation(); onChange(""); } }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="field field-sm !pl-9 !pr-9"
      />
      {value && (
        <button onClick={() => onChange("")} aria-label="Limpar busca" className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-[7px] text-[var(--text-muted)] hover:text-[var(--text-primary)]">
          <X size={14} />
        </button>
      )}
    </div>
  );
}
