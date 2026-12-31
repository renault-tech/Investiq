import { create } from "zustand";

interface FinanceScopeStore {
  /** Conta em foco: resumo, gráficos, transações e exportação mostram só ela.
   *  null = tudo junto. */
  activeAccountId: string | null;
  setActiveAccountId: (id: string | null) => void;
  /** Titular em foco ("" = todos). Fica entre as telas: quem está olhando as
   *  contas da mãe continua nelas ao ir de Finanças para Cartões. */
  holder: string;
  setHolder: (holder: string) => void;
}

// Não persiste de propósito: é um recorte do momento. Reabrir o app dias depois
// já filtrado, sem lembrar por quê, confunde mais do que ajuda.
export const useFinanceScopeStore = create<FinanceScopeStore>()((set) => ({
  activeAccountId: null,
  setActiveAccountId: (id) => set({ activeAccountId: id }),
  holder: "",
  // A conta em foco pode ser de outro titular: trocar de pessoa solta a conta.
  setHolder: (holder) => set({ holder, activeAccountId: null }),
}));

export function useHolderScope(): [string, (holder: string) => void] {
  return [useFinanceScopeStore((s) => s.holder), useFinanceScopeStore((s) => s.setHolder)];
}
