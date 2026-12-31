"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeftRight, CreditCard, House, LogOut, Menu as MenuIcon, Moon, Plus, Sun } from "lucide-react";
import { Sheet } from "@/components/ui/Modal";
import { useUIStore } from "@/store/useUIStore";
import { NAV_ITEMS, SECONDARY_NAV, activeNavHref } from "@/lib/nav-items";
import { useLogout, useThemeToggle } from "./AccountMenu";

const TABS = [
  { href: "/overview", label: "Início", icon: House },
  { href: "/transactions", label: "Transações", icon: ArrowLeftRight },
  null, // lugar do botão de lançar
  { href: "/finances/cards", label: "Cartões", icon: CreditCard },
];

const TAB = "flex flex-col items-center justify-center gap-1 h-full text-[11px] font-medium transition-colors";

/** Barra do celular: três destinos diários, o "+" no polegar e o resto em Menu. */
export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const openComposer = useUIStore((s) => s.openComposer);
  const { dark, toggle } = useThemeToggle();
  const signOut = useLogout();
  const activeHref = activeNavHref(pathname, [...NAV_ITEMS, ...SECONDARY_NAV]);
  const inTabs = TABS.some((t) => t?.href === activeHref);

  return (
    <>
      <nav aria-label="Atalhos" className="glass md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border)] pb-safe">
        <div className="grid grid-cols-5 h-16">
          {TABS.map((tab) =>
            tab ? (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={tab.href === activeHref ? "page" : undefined}
                className={`${TAB} ${tab.href === activeHref ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"}`}
              >
                <tab.icon size={21} strokeWidth={1.9} />
                {tab.label}
              </Link>
            ) : (
              <button key="novo" onClick={() => openComposer()} aria-label="Novo lançamento" className="flex items-center justify-center">
                <span className="w-12 h-12 rounded-[16px] flex items-center justify-center bg-[var(--accent)] text-[var(--on-accent)]"><Plus size={24} /></span>
              </button>
            )
          )}
          <button onClick={() => setMenu(true)} aria-label="Abrir menu" className={`${TAB} ${inTabs ? "text-[var(--text-secondary)]" : "text-[var(--accent)]"}`}>
            <MenuIcon size={21} strokeWidth={1.9} />
            Menu
          </button>
        </div>
      </nav>

      {menu && (
        <Sheet title="Menu" onClose={() => setMenu(false)}>
          <div className="grid grid-cols-3 gap-2">
            {[...NAV_ITEMS, ...SECONDARY_NAV].map(({ href, label, icon: Icon }) => (
              <button
                key={href}
                onClick={() => { setMenu(false); router.push(href); }}
                aria-current={href === activeHref ? "page" : undefined}
                className={`flex flex-col items-start justify-between gap-3 min-h-[84px] p-3 rounded-[14px] text-left text-[12.5px] leading-tight bg-[var(--surface-2)] ${
                  href === activeHref ? "text-[var(--accent)]" : "text-[var(--text-primary)]"}`}
              >
                <Icon size={19} strokeWidth={1.8} />
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={toggle} className="flex-1 h-11 rounded-[12px] bg-[var(--surface-2)] text-[13.5px] flex items-center justify-center gap-2">
              {dark ? <Sun size={16} /> : <Moon size={16} />} {dark ? "Tema claro" : "Tema escuro"}
            </button>
            <button onClick={signOut} className="flex-1 h-11 rounded-[12px] bg-[var(--surface-2)] text-[13.5px] text-[var(--danger)] flex items-center justify-center gap-2">
              <LogOut size={16} /> Sair
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
