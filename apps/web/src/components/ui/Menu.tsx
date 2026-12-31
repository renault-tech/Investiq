"use client";

import { ReactNode } from "react";
import { DropdownMenu } from "radix-ui";
import { LucideIcon } from "lucide-react";

export function Menu({ trigger, children, align = "end", width = 220 }: { trigger: ReactNode; children: ReactNode; align?: "start" | "end"; width?: number }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align={align} sideOffset={6} collisionPadding={10} style={{ minWidth: width }} className="glass-pop animate-pop z-[80] rounded-[14px] p-1.5 outline-none">
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function MenuItem({ icon: Icon, children, onSelect, danger, hint, disabled }: {
  icon?: LucideIcon; children: ReactNode; onSelect: () => void; danger?: boolean; hint?: string; disabled?: boolean;
}) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={`flex items-center gap-2.5 min-h-10 px-2.5 py-1.5 rounded-[9px] text-[13.5px] cursor-pointer outline-none data-[highlighted]:bg-[var(--surface-3)] data-[disabled]:opacity-45 ${
        danger ? "text-[var(--danger)]" : "text-[var(--text-secondary)] data-[highlighted]:text-[var(--text-primary)]"}`}
    >
      {Icon && <Icon size={16} aria-hidden className="flex-shrink-0" />}
      <span className="flex-1 min-w-0">
        {children}
        {hint && <span className="block text-[12px] text-[var(--text-muted)]">{hint}</span>}
      </span>
    </DropdownMenu.Item>
  );
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="h-px my-1.5 mx-1 bg-[var(--border)]" />;
}
