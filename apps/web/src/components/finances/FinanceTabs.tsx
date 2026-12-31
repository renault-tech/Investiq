"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/finances", label: "Mês" },
  { href: "/finances/calendario", label: "Calendário" },
  { href: "/finances/planejamento", label: "Planejamento" },
  { href: "/finances/analise", label: "Análise" },
  { href: "/finances/importar", label: "Importar" },
] as const;

export function FinanceTabs() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-5 overflow-x-auto border-b border-[var(--border)] px-4 md:px-7 [scrollbar-width:none]" aria-label="Telas de Finanças">
      {TABS.map(({ href, label }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center h-11 text-[13.5px] whitespace-nowrap border-b-2 -mb-px transition-colors ${
              active ? "border-[var(--accent)] text-[var(--text-primary)] font-medium" : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
