"use client";

import { ReactNode } from "react";

interface FieldProps {
  id: string;
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
}

/** Rótulo, ajuda e erro de um campo — a moldura comum de Input, Select, data e
 *  valor. O controle dentro usa a classe `.field` e recebe o mesmo `id`. */
export function Field({ id, label, hint, error, children, className = "" }: FieldProps) {
  return (
    <div className={`min-w-0 ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-[12px] text-[var(--danger)]">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-[12px] text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}
