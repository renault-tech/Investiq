import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { DEFAULT_ACCENT_ID, getAccentOption } from "@/lib/accentPalette";
import { DEFAULT_TICKER_INSTRUMENTS } from "@/lib/market-instruments";

export type Period = "1M" | "6M" | "1A" | "Tudo";
export type Density = "comfortable" | "compact";

/** Valores iniciais do formulário de lançamento, quando ele é aberto de um
 *  contexto que já sabe a resposta (o cartão aberto, a conta do extrato). */
export interface ComposerPreset {
  type?: "expense" | "income" | "transfer";
  accountId?: string;
  cardId?: string;
  date?: string;
  description?: string;
  amount?: number;
}

interface UIStore {
  fontScale: number;
  sidebarCollapsed: boolean;
  privacy: boolean;
  period: Period;
  customize: boolean;
  accentColorId: string;
  density: Density;
  /** Tickers (ex.: "^BVSP") mostrados na faixa de mercado do cabeçalho —
   *  ver lib/market-instruments.ts para a lista completa disponível. */
  tickerInstruments: string[];
  tickerVisible: boolean;
  /** Formulário de lançamento aberto (null = fechado). Fica aqui porque é
   *  chamado do topo, do menu do celular, da busca e de dentro das telas. */
  composer: ComposerPreset | null;
  openComposer: (preset?: ComposerPreset) => void;
  closeComposer: () => void;
  setTickerVisible: (visible: boolean) => void;
  setFontScale: (scale: number) => void;
  toggleSidebar: () => void;
  togglePrivacy: () => void;
  setPeriod: (period: Period) => void;
  toggleCustomize: () => void;
  setAccentColor: (id: string) => void;
  setDensity: (density: Density) => void;
  setTickerInstruments: (tickers: string[]) => void;
}

/** Densidade afeta o padding vertical das tabelas de listagem (Posições,
 * Transações) via a variável --table-row-py, lida em globals.css pela
 * classe .density-table — não é decorativo, muda quantas linhas cabem na
 * tela sem rolar. */
function applyDensity(density: Density) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.density = density;
}

/** Aplica as duas variantes (claro/escuro) da cor escolhida — e o texto/ícone
 * que deve ficar por cima dela (--on-accent-override-*), que muda de tom
 * conforme o contraste real de cada cor exigir (ver accentPalette.ts) — ou
 * remove os overrides e volta ao verde padrão do design system, se for a
 * opção "green". */
function applyAccentColor(id: string) {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  if (id === DEFAULT_ACCENT_ID) {
    root.removeProperty("--accent-override-light");
    root.removeProperty("--accent-override-dark");
    root.removeProperty("--on-accent-override-light");
    root.removeProperty("--on-accent-override-dark");
    return;
  }
  const option = getAccentOption(id);
  root.setProperty("--accent-override-light", option.light);
  root.setProperty("--accent-override-dark", option.dark);
  root.setProperty("--on-accent-override-light", option.onLight);
  root.setProperty("--on-accent-override-dark", option.onDark);
}

export const useUIStore = create<UIStore>()(
  persist(
    (set) => ({
      fontScale: 1.0,
      sidebarCollapsed: false,
      privacy: false,
      period: "6M",
      customize: false,
      accentColorId: DEFAULT_ACCENT_ID,
      density: "comfortable",
      tickerInstruments: DEFAULT_TICKER_INSTRUMENTS,
      tickerVisible: true,
      composer: null,
      openComposer: (preset = {}) => set({ composer: preset }),
      closeComposer: () => set({ composer: null }),
      setTickerVisible: (visible) => set({ tickerVisible: visible }),
      setFontScale: (scale) => {
        const clamped = Math.min(1.5, Math.max(0.75, scale));
        set({ fontScale: clamped });
        if (typeof document !== "undefined") {
          document.documentElement.style.setProperty("--font-scale", String(clamped));
        }
      },
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      togglePrivacy: () => set((s) => ({ privacy: !s.privacy })),
      setPeriod: (period) => set({ period }),
      toggleCustomize: () => set((s) => ({ customize: !s.customize })),
      setAccentColor: (id) => {
        set({ accentColorId: id });
        applyAccentColor(id);
      },
      setDensity: (density) => {
        set({ density });
        applyDensity(density);
      },
      setTickerInstruments: (tickers) => set({ tickerInstruments: tickers }),
    }),
    {
      name: "investiq-ui",
      storage: createJSONStorage(() => localStorage),
      // `customize` fica de fora de propósito: é um modo de edição momentâneo
      // do dashboard, não uma preferência — voltar ao app dias depois já em
      // modo de edição seria desconcertante. O resto o usuário espera que
      // permaneça: esconder valores num monitor compartilhado não pode
      // desligar sozinho a cada F5.
      partialize: (s) => ({
        fontScale: s.fontScale,
        sidebarCollapsed: s.sidebarCollapsed,
        privacy: s.privacy,
        period: s.period,
        accentColorId: s.accentColorId,
        density: s.density,
        tickerInstruments: s.tickerInstruments,
        tickerVisible: s.tickerVisible,
      }),
      onRehydrateStorage: () => (state) => {
        if (state && typeof document !== "undefined") {
          document.documentElement.style.setProperty("--font-scale", String(state.fontScale));
          applyAccentColor(state.accentColorId);
          applyDensity(state.density);
        }
      },
    }
  )
);

/** Máscara de valores monetários quando o modo privacidade está ativo. */
export function maskValue(text: string, privacy: boolean): string {
  return privacy ? "•••••••" : text;
}
