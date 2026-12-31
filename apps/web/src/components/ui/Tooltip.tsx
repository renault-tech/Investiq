"use client";

import { ReactNode } from "react";
import { Tooltip as T } from "radix-ui";

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <T.Provider delayDuration={250} skipDelayDuration={400}>{children}</T.Provider>;
}

/** Dica curta em hover e foco. Para nomear um botão só de ícone, o botão
 *  continua precisando do próprio aria-label. */
export function Tooltip({ label, side = "bottom", children, shortcut, disabled }: {
  label: ReactNode; side?: "top" | "bottom" | "left" | "right"; children: ReactNode; shortcut?: string; disabled?: boolean;
}) {
  if (disabled) return <>{children}</>;
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={8} collisionPadding={8} className="glass-pop animate-pop z-[95] flex items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] max-w-[260px]">
          {label}
          {shortcut && <kbd className="text-[11px] text-[var(--text-muted)] font-sans">{shortcut}</kbd>}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
