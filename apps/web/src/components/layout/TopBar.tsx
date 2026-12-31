"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Check, Eye, EyeOff, LayoutGrid, Plus, Search, SlidersHorizontal } from "lucide-react";
import { Popover } from "radix-ui";
import { useShallow } from "zustand/react/shallow";
import { Segmented } from "@/components/ui/Segmented";
import { Tooltip } from "@/components/ui/Tooltip";
import { useMarketQuotes } from "@/hooks/useAssetData";
import { MARKET_INSTRUMENTS, formatInstrumentValue } from "@/lib/market-instruments";
import { formatPercent } from "@/lib/number-format";
import { useUIStore, type Period } from "@/store/useUIStore";
import { useUserStore } from "@/store/useUserStore";
import { AccountMenu, Avatar } from "./AccountMenu";
import { ActionCenterDropdown } from "./ActionCenterDropdown";
import { NotificationsDropdown } from "./NotificationsDropdown";
import { OPEN_COMMAND_PALETTE_EVENT } from "./CommandPalette";
import { TOPBAR_BUTTON } from "./topbar-button";
import { changeColor } from "@/lib/money";

const PERIODS: { value: Period; label: string }[] = [
  { value: "1M", label: "1 mês" },
  { value: "6M", label: "6 meses" },
  { value: "1A", label: "1 ano" },
  { value: "Tudo", label: "Tudo" },
];

// A busca é por prefixo e para no primeiro que casa: o mais específico antes.
const PAGE_TITLES: [string, string][] = [
  ["/overview", "Visão geral"],
  ["/finances/cards", "Cartões de crédito"],
  ["/finances/contas", "Contas"],
  ["/finances", "Finanças"],
  ["/investments", "Investimentos"],
  ["/trader", "Trader"],
  ["/transactions", "Transações"],
  ["/goals", "Metas e planejamento"],
  ["/taxes", "Impostos e IR"],
  ["/reports", "Relatórios"],
  ["/analysis", "Análise da carteira"],
  ["/settings", "Configurações"],
  ["/ajuda", "Ajuda"],
];

/** A faixa só existe a partir de `lg`. Esconder por CSS não basta: o
 * componente continuaria montado e a query rebuscaria cotações de minuto em
 * minuto, em toda tela, para quem nem vê a faixa. Aqui ela nem monta. */
function useIsWideScreen() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return wide;
}

/** Faixa de cotações, em rolagem contínua (CSS puro): a lista é repetida até
 *  passar da largura da tela, essa metade é renderizada duas vezes e desliza
 *  exatamente uma metade, então o recomeço não aparece.
 *
 *  Não é montada no Trader, que já tem o painel completo de mercado: a chave da
 *  consulta é a lista de tickers, e as duas juntas dobrariam as buscas. */
function TickerStrip() {
  const { tickers, setTickers, setVisible } = useUIStore(
    useShallow((s) => ({ tickers: s.tickerInstruments, setTickers: s.setTickerInstruments, setVisible: s.setTickerVisible }))
  );
  const selected = MARKET_INSTRUMENTS.filter((i) => tickers.includes(i.ticker));
  const { data, isLoading } = useMarketQuotes(selected.map((i) => i.ticker));
  const byTicker = new Map((data ?? []).map((q) => [q.ticker, q]));

  const repeats = selected.length ? Math.ceil(15 / selected.length) : 0;
  const half = Array.from({ length: repeats }, () => selected).flat();

  const renderItem = (inst: (typeof MARKET_INSTRUMENTS)[number], key: string) => {
    const q = byTicker.get(inst.ticker);
    return (
      <span key={key} className="flex items-baseline gap-2 whitespace-nowrap tabular-nums">
        <span className="text-[12.5px] text-[var(--text-muted)]">{inst.label}</span>
        <span className="text-[14px] font-medium">{q ? formatInstrumentValue(q.price, inst.kind) : "–"}</span>
        {q?.change_pct != null && (
          <span className="text-[12.5px]" style={{ color: changeColor(q.change_pct) }}>
            {formatPercent(q.change_pct, 2, { signed: true })}
          </span>
        )}
      </span>
    );
  };

  return (
    <div className="flex items-center h-10 border-b border-[var(--border)]">
      <div className="flex items-center h-full pl-6 pr-4 flex-shrink-0">
        <span className="text-[12.5px] font-medium text-[var(--text-secondary)]">Mercado</span>
      </div>
      <div className="flex-1 overflow-hidden h-full [mask-image:linear-gradient(90deg,transparent,#000_28px,#000_calc(100%-28px),transparent)]">
        {selected.length === 0 ? (
          <span className="flex items-center h-full pl-8 text-[13px] text-[var(--text-muted)]">Nenhuma cotação escolhida.</span>
        ) : !isLoading && !data?.length ? (
          <span className="flex items-center h-full pl-8 text-[13px] text-[var(--text-muted)]">Cotações fora do ar agora.</span>
        ) : (
          <div className="flex items-center h-full w-max animate-ticker-scroll" style={{ animationDuration: `${half.length * 5}s` }}>
            {[0, 1].map((copy) => (
              <div key={copy} aria-hidden={copy === 1} className="flex items-center gap-9 pl-9">
                {half.map((inst, i) => renderItem(inst, `${copy}-${i}`))}
              </div>
            ))}
          </div>
        )}
      </div>
      <Popover.Root>
        <Popover.Trigger asChild>
          <button aria-label="Personalizar cotações" title="Personalizar cotações" className="w-11 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <SlidersHorizontal size={15} />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="end" sideOffset={4} collisionPadding={10} className="glass-pop animate-pop z-[80] w-60 rounded-[14px] p-1.5 outline-none">
            <div className="px-2.5 py-1.5 text-[12px] text-[var(--text-muted)]">Cotações na faixa</div>
            {MARKET_INSTRUMENTS.map((inst) => (
              <label key={inst.ticker} className="flex items-center gap-2.5 h-9 px-2.5 rounded-[9px] text-[13.5px] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={tickers.includes(inst.ticker)}
                  onChange={() => setTickers(tickers.includes(inst.ticker) ? tickers.filter((t) => t !== inst.ticker) : [...tickers, inst.ticker])}
                />
                {inst.label}
              </label>
            ))}
            <button onClick={() => setVisible(false)} className="w-full h-9 mt-1 px-2.5 rounded-[9px] text-left text-[13.5px] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] border-t border-[var(--border)]">
              Ocultar a faixa
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

export function TopBar() {
  const { privacy, togglePrivacy, period, setPeriod, customize, toggleCustomize, tickerVisible, openComposer } = useUIStore(
    useShallow((s) => ({
      privacy: s.privacy,
      togglePrivacy: s.togglePrivacy,
      period: s.period,
      setPeriod: s.setPeriod,
      customize: s.customize,
      toggleCustomize: s.toggleCustomize,
      tickerVisible: s.tickerVisible,
      openComposer: s.openComposer,
    }))
  );
  const user = useUserStore((s) => s.user);
  const pathname = usePathname();
  const wide = useIsWideScreen();

  const isOverview = pathname.startsWith("/overview");
  const isCustomizable = isOverview || pathname === "/finances";
  const title = PAGE_TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? "InvestIQ";
  const customizeLabel = customize ? "Concluir personalização" : "Personalizar cards";
  const privacyLabel = privacy ? "Mostrar valores" : "Ocultar valores";

  return (
    <div className="glass sticky top-0 z-30">
      {wide && tickerVisible && !pathname.startsWith("/trader") && <TickerStrip />}
      <header className="flex items-center gap-1 h-14 px-4 md:px-6 border-b border-[var(--border)]">
        {/* Div, não h1: algumas telas têm o próprio título de nível 1. */}
        <div data-page-title className="flex-1 min-w-0 truncate text-[18px] font-semibold tracking-[-.022em]">{title}</div>

        {isOverview && (
          <div data-tour="topbar-period" className="hidden md:block mr-2">
            <Segmented value={period} onChange={setPeriod} options={PERIODS} ariaLabel="Período dos gráficos" />
          </div>
        )}

        <button
          onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
          aria-label="Buscar (Ctrl+K)"
          className={`${TOPBAR_BUTTON} lg:justify-start lg:gap-2 lg:w-56 lg:px-3 lg:mr-1 lg:bg-[var(--surface-2)] lg:border lg:border-[var(--border)] lg:text-[13px] lg:text-[var(--text-muted)]`}
        >
          <Search size={17} className="lg:w-[15px] flex-shrink-0" />
          <span className="hidden lg:inline flex-1 text-left">Buscar</span>
          <kbd className="hidden lg:inline font-sans text-[11.5px]">Ctrl K</kbd>
        </button>

        {isCustomizable && (
          <Tooltip label={customizeLabel}>
            <button
              onClick={toggleCustomize}
              aria-label={customizeLabel}
              aria-pressed={customize}
              className={customize ? "h-9 px-3 rounded-[10px] flex items-center gap-1.5 text-[13px] font-medium bg-[var(--glow)] text-[var(--accent)]" : TOPBAR_BUTTON}
            >
              {customize ? <><Check size={16} /> Concluir</> : <LayoutGrid size={17} />}
            </button>
          </Tooltip>
        )}

        <Tooltip label={privacyLabel}>
          <button data-tour="topbar-privacy" onClick={togglePrivacy} aria-label={privacyLabel} aria-pressed={privacy} className={TOPBAR_BUTTON}>
            {privacy ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </Tooltip>

        <ActionCenterDropdown />
        <NotificationsDropdown />

        <button
          data-tour="new-transaction"
          onClick={() => openComposer()}
          className="hidden md:flex items-center gap-1.5 h-9 pl-3 pr-3.5 ml-2 rounded-[10px] text-[13.5px] font-semibold flex-shrink-0 bg-[var(--accent)] text-[var(--on-accent)] hover:brightness-105 active:brightness-95 transition"
        >
          <Plus size={16} strokeWidth={2.4} /> Nova transação
        </button>

        {user && (
          <div className="md:hidden pl-1">
            <AccountMenu trigger={<button aria-label="Menu da conta" className="flex"><Avatar size={32} /></button>} />
          </div>
        )}
      </header>
    </div>
  );
}
