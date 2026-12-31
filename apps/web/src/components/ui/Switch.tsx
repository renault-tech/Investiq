"use client";

import { ReactNode, useId } from "react";
import { Switch as S } from "radix-ui";

/** Liga/desliga com efeito imediato, com o rótulo inteiro clicável. */
export function Switch({ checked, onChange, label, hint, disabled, id }: {
  checked: boolean; onChange: (checked: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean; id?: string;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className="flex items-center justify-between gap-4 min-h-10">
      <label htmlFor={fieldId} className="min-w-0 cursor-pointer">
        <span className="block text-[14px]">{label}</span>
        {hint && <span className="block text-[12.5px] text-[var(--text-muted)]">{hint}</span>}
      </label>
      <S.Root
        id={fieldId}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="w-[42px] h-[25px] flex-shrink-0 rounded-full border border-[var(--border-strong)] bg-[var(--surface-3)] data-[state=checked]:bg-[var(--accent)] data-[state=checked]:border-transparent transition-colors disabled:opacity-50"
      >
        <S.Thumb className="block w-[19px] h-[19px] translate-x-[2px] rounded-full bg-[var(--text-primary)] transition-transform data-[state=checked]:translate-x-[19px] data-[state=checked]:bg-[var(--on-accent)]" />
      </S.Root>
    </div>
  );
}
