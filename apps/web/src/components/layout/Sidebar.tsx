"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { ChevronsUpDown, Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Tooltip } from "@/components/ui/Tooltip";
import { useUIStore } from "@/store/useUIStore";
import { useUserStore } from "@/store/useUserStore";
import { NAV_GROUPS, activeNavHref } from "@/lib/nav-items";
import { AccountMenu, Avatar, useThemeToggle } from "./AccountMenu";

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="flex items-center justify-center flex-shrink-0 font-bold tracking-[-.05em] bg-[var(--accent)] text-[var(--on-accent)]"
      style={{ width: size, height: size, borderRadius: size * 0.3, fontSize: size * 0.44 }}
    >
      iQ
    </span>
  );
}

const ICON_BUTTON = "w-9 h-9 rounded-[10px] flex items-center justify-center flex-shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] transition-colors";

/** Barra lateral recolhível (botão ou Ctrl+B). Recolhida, vira um trilho de
 *  ícones com o nome em dica ao passar o mouse ou focar. */
export function Sidebar() {
  const activeHref = activeNavHref(usePathname());
  const { collapsed, toggleSidebar } = useUIStore(
    useShallow((s) => ({ collapsed: s.sidebarCollapsed, toggleSidebar: s.toggleSidebar }))
  );
  const user = useUserStore((s) => s.user);
  const { mounted, dark, toggle } = useThemeToggle();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  return (
    <aside
      // Só a largura anima. Com transition-all, trocar o tema interpolaria
      // também fundo e cor e a barra passaria um instante num cinza qualquer.
      className="glass hidden md:flex flex-shrink-0 flex-col h-full border-r border-[var(--border)] transition-[width] duration-200"
      style={{ width: collapsed ? 68 : 232 }}
    >
      <div className={`flex items-center h-14 flex-shrink-0 ${collapsed ? "justify-center" : "pl-4 pr-2.5 gap-2.5"}`}>
        {collapsed ? (
          <Tooltip label="Expandir menu" side="right" shortcut="Ctrl B">
            <button onClick={toggleSidebar} aria-label="Expandir menu" className={ICON_BUTTON}><PanelLeftOpen size={18} /></button>
          </Tooltip>
        ) : (
          <>
            <Logo />
            <span className="flex-1 text-[16px] font-semibold tracking-[-.025em]">InvestIQ</span>
            <Tooltip label="Recolher menu" side="right" shortcut="Ctrl B">
              <button onClick={toggleSidebar} aria-label="Recolher menu" className={ICON_BUTTON}><PanelLeftClose size={18} /></button>
            </Tooltip>
          </>
        )}
      </div>

      <nav aria-label="Principal" className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-3">
        {NAV_GROUPS.map((group, i) => (
          <div key={group.title ?? "inicio"} className={i === 0 ? "" : collapsed ? "mt-2.5 pt-2.5 border-t border-[var(--border)]" : "mt-5"}>
            {group.title && !collapsed && (
              <div className="px-2.5 pb-1.5 text-[12px] text-[var(--text-muted)]">{group.title}</div>
            )}
            <div className="flex flex-col gap-0.5">
              {group.items.map(({ href, label, icon: Icon }) => {
                const active = href === activeHref;
                return (
                  <Tooltip key={href} label={label} side="right" disabled={!collapsed}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      aria-label={collapsed ? label : undefined}
                      className={`flex items-center h-[38px] rounded-[10px] text-[14px] transition-colors ${
                        collapsed ? "justify-center" : "gap-3 px-2.5"} ${
                        active
                          ? "bg-[var(--surface-3)] text-[var(--text-primary)] font-medium shadow-[inset_0_1px_0_var(--hairline)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"}`}
                    >
                      <Icon size={18} strokeWidth={active ? 2.1 : 1.8} className={`flex-shrink-0 ${active ? "text-[var(--accent)]" : ""}`} />
                      {!collapsed && <span className="truncate">{label}</span>}
                    </Link>
                  </Tooltip>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className={`flex items-center gap-1 p-2.5 border-t border-[var(--border)] ${collapsed ? "flex-col" : ""}`}>
        {mounted && (
          <Tooltip label={dark ? "Usar tema claro" : "Usar tema escuro"} side="right">
            <button onClick={toggle} title="Alternar tema" aria-label="Alternar tema" className={`${ICON_BUTTON} ${collapsed ? "" : "order-2"}`}>
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </Tooltip>
        )}
        {user && (
          <AccountMenu
            align="start"
            trigger={
              <button
                aria-label="Menu da conta"
                className={`flex items-center rounded-[10px] hover:bg-[var(--surface-2)] transition-colors ${collapsed ? "w-9 h-9 justify-center" : "flex-1 min-w-0 gap-2.5 p-1.5 text-left"}`}
              >
                <Avatar />
                {!collapsed && (
                  <>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-medium truncate leading-tight">{user.full_name ?? user.email}</span>
                      {user.full_name && <span className="block text-[12px] text-[var(--text-muted)] truncate leading-tight">{user.email}</span>}
                    </span>
                    <ChevronsUpDown size={14} aria-hidden className="text-[var(--text-muted)] flex-shrink-0" />
                  </>
                )}
              </button>
            }
          />
        )}
      </div>
    </aside>
  );
}
