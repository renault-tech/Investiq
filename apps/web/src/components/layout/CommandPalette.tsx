"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Dialog } from "radix-ui";
import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, CreditCard, Eye, EyeOff, Landmark, LineChart, LucideIcon, Moon, Search, Settings, Sun } from "lucide-react";
import { useTour } from "@/components/tour/TourProvider";
import { useAccounts } from "@/hooks/useAccounts";
import { useCards } from "@/hooks/useCards";
import { NAV_ITEMS, SECONDARY_NAV } from "@/lib/nav-items";
import { useUIStore } from "@/store/useUIStore";

/** Abre a busca a partir de outro componente (o botão do cabeçalho). */
export const OPEN_COMMAND_PALETTE_EVENT = "investiq:open-command-palette";

interface Item { id: string; label: string; hint?: string; icon: LucideIcon; run: () => void }

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const { active: tourActive } = useTour();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      // Com o tour aberto a busca ficaria atrás do balão, recebendo teclado às cegas.
      if (!tourActive) setOpen((v) => !v);
    };
    const onRequest = () => { if (!tourActive) setOpen(true); };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onRequest);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onRequest);
    };
  }, [tourActive]);

  return open && !tourActive ? <Palette onClose={() => setOpen(false)} /> : null;
}

function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { privacy, togglePrivacy, openComposer } = useUIStore();
  const { data: accounts = [] } = useAccounts();
  const { data: cards = [] } = useCards();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  const q = fold(query.trim());
  // Quem começa com o texto vem antes: "trans" é Transações, não "Nova transferência".
  const starts = (i: Item) => Number(q !== "" && fold(i.label).startsWith(q));
  const match = (items: Item[]) => (q ? items.filter((i) => fold(`${i.label} ${i.hint ?? ""}`).includes(q)).sort((a, b) => starts(b) - starts(a)) : items);
  const go = (href: string) => () => router.push(href);

  const screens = [...NAV_ITEMS, ...SECONDARY_NAV.filter((n) => n.href !== "/settings")]
    .map((n) => ({ id: n.href, label: n.label, icon: n.icon, run: go(n.href) }));
  const wallets: Item[] = [
    ...accounts.filter((a) => a.is_active).map((a) => ({ id: a.id, label: a.name, hint: a.holder ? `conta de ${a.holder}` : "conta", icon: Landmark, run: go(`/finances/contas?conta=${a.id}`) })),
    ...cards.filter((c) => c.is_active).map((c) => ({ id: c.id, label: c.name, hint: c.holder ? `cartão de ${c.holder}` : "cartão", icon: CreditCard, run: go(`/finances/cards?card=${c.id}`) })),
  ];
  const ticker = query.trim().toUpperCase();
  const dark = theme !== "light";
  const groups = [
    { title: "Lançar", items: match([
      { id: "expense", label: "Nova despesa", icon: ArrowUpRight, run: () => openComposer({ type: "expense" }) },
      { id: "income", label: "Nova receita", icon: ArrowDownLeft, run: () => openComposer({ type: "income" }) },
      { id: "transfer", label: "Nova transferência", icon: ArrowRightLeft, run: () => openComposer({ type: "transfer" }) },
    ]) },
    { title: "Telas", items: match(screens) },
    // Só com busca: a lista inteira de contas empurraria o resto para fora.
    { title: "Contas e cartões", items: q ? match(wallets) : [] },
    { title: "Ativos", items: /^[A-Z][A-Z0-9]{1,7}$/.test(ticker) ? [{ id: "ticker", label: `Ir para ${ticker}`, icon: LineChart, run: go(`/investments/${ticker}`) }] : [] },
    { title: "Preferências", items: match([
      { id: "privacy", label: privacy ? "Mostrar valores" : "Esconder valores", icon: privacy ? Eye : EyeOff, run: togglePrivacy },
      { id: "theme", label: dark ? "Mudar para tema claro" : "Mudar para tema escuro", icon: dark ? Sun : Moon, run: () => setTheme(dark ? "light" : "dark") },
      { id: "settings", label: "Configurações", icon: Settings, run: go("/settings") },
    ]) },
  ].filter((g) => g.items.length > 0).sort((a, b) => starts(b.items[0]) - starts(a.items[0]));
  const flat: Item[] = groups.flatMap((g) => g.items);

  const run = (item?: Item) => { if (item) { onClose(); item.run(); } };
  const move = (to: number) => setSelected(Math.max(0, Math.min(to, flat.length - 1)));

  useEffect(() => {
    document.getElementById(`palette-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  return (
    <Dialog.Root open onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-[3px] animate-fade" />
        <Dialog.Content aria-describedby={undefined} className="glass-pop animate-pop fixed z-[70] left-1/2 top-3 sm:top-[12vh] -translate-x-1/2 w-[calc(100%-24px)] max-w-[600px] rounded-[18px] overflow-hidden outline-none">
          <Dialog.Title className="sr-only">Buscar</Dialog.Title>
          <div className="flex items-center gap-3 px-4 h-14 border-b border-[var(--border)]">
            <Search size={18} className="text-[var(--text-muted)] flex-shrink-0" aria-hidden />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls="palette-list"
              aria-activedescendant={flat.length ? `palette-${selected}` : undefined}
              aria-label="Buscar"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setSelected(0); }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); move(selected + 1); }
                else if (e.key === "ArrowUp") { e.preventDefault(); move(selected - 1); }
                else if (e.key === "Enter") { e.preventDefault(); run(flat[selected]); }
              }}
              placeholder="Buscar telas, contas, cartões ou um ativo"
              className="flex-1 min-w-0 h-full bg-transparent text-[16px] sm:text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            <kbd className="hidden sm:block text-[12px] text-[var(--text-muted)] border border-[var(--border)] rounded-[6px] px-1.5 py-0.5">Esc</kbd>
          </div>
          <div id="palette-list" role="listbox" aria-label="Resultados" className="max-h-[min(60vh,520px)] overflow-y-auto overscroll-contain p-2">
            {groups.map((g) => (
              <div key={g.title} role="group" aria-label={g.title} className="pb-1.5">
                <div className="text-[12.5px] text-[var(--text-muted)] px-3 pt-2 pb-1">{g.title}</div>
                {g.items.map((item) => {
                  const index = flat.indexOf(item);
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      id={`palette-${index}`}
                      role="option"
                      aria-selected={index === selected}
                      tabIndex={-1}
                      onMouseMove={() => { if (index !== selected) setSelected(index); }}
                      onClick={() => run(item)}
                      className={`w-full flex items-center gap-3 px-3 h-10 rounded-[10px] text-[14px] text-left text-[var(--text-primary)] ${index === selected ? "bg-[var(--surface-3)]" : ""}`}
                    >
                      <Icon size={17} className="flex-shrink-0 text-[var(--text-secondary)]" aria-hidden />
                      <span className="truncate">{item.label}</span>
                      {item.hint && <span className="ml-auto text-[12.5px] text-[var(--text-muted)] whitespace-nowrap">{item.hint}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
            {flat.length === 0 && <p className="text-center text-[14px] text-[var(--text-secondary)] py-10">Nada encontrado.</p>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
