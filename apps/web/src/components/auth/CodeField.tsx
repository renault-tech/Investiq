"use client";

import { Input } from "@/components/ui/Input";

/** Código de seis números. O teclado numérico abre no celular e o próprio
 *  aparelho oferece o código (`one-time-code`). Com `recovery`, aceita letras. */
export function CodeField({ value, onChange, error, recovery = false, label, autoFocus = true }: {
  value: string; onChange: (value: string) => void; error?: string; recovery?: boolean; label?: string; autoFocus?: boolean;
}) {
  return (
    <Input
      key={recovery ? "recuperacao" : "codigo"}
      label={label ?? (recovery ? "Código de recuperação" : "Código do aplicativo")}
      value={value}
      onChange={(e) => onChange(recovery ? e.target.value.toUpperCase().slice(0, 12) : e.target.value.replace(/\D/g, "").slice(0, 6))}
      error={error}
      inputMode={recovery ? "text" : "numeric"}
      autoComplete="one-time-code"
      autoCapitalize="characters"
      spellCheck={false}
      autoFocus={autoFocus}
      placeholder={recovery ? "XXXXX-XXXXX" : "000000"}
      className="tabular-nums tracking-[.18em] text-[17px]"
    />
  );
}
