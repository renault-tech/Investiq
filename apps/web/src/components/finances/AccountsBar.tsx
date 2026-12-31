"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";
import { useAccounts } from "@/hooks/useAccounts";
import { useMask } from "@/hooks/useMask";
import { useFinanceScopeStore, useHolderScope } from "@/store/useFinanceScopeStore";
import { accountColor } from "@/lib/card-look";
import { matchesHolder } from "@/lib/holders";
import { formatBRL } from "@/lib/money";
import { Skeleton } from "@/components/ui/Skeleton";
import { AccountModal } from "./AccountModal";
import { HolderFilter } from "./HolderSelect";

/** Contas numa faixa: saldo de cada uma à vista e um clique para ver a tela só
 *  dela. O extrato completo fica em Contas. */
export function AccountsBar() {
  const { data: accounts = [], isLoading, isError, refetch } = useAccounts();
  const mask = useMask();
  const [creating, setCreating] = useState(false);
  const [holder, setHolder] = useHolderScope();
  const activeId = useFinanceScopeStore((s) => s.activeAccountId);
  const setActive = useFinanceScopeStore((s) => s.setActiveAccountId);

  const visible = accounts.filter((a) => a.is_active && matchesHolder(a.holder, holder));
  const total = visible.filter((a) => a.include_in_total).reduce((sum, a) => sum + a.balance, 0);

  // Conta arquivada ou apagada não pode deixar a tela presa num filtro invisível.
  useEffect(() => {
    if (activeId && accounts.length > 0 && !accounts.some((a) => a.id === activeId)) setActive(null);
  }, [accounts, activeId, setActive]);

  const chip = (active: boolean) =>
    `flex items-center gap-2 h-10 px-3.5 rounded-[11px] border text-[13px] whitespace-nowrap flex-shrink-0 transition-colors ${
      active ? "border-[var(--accent)] bg-[var(--glow)]" : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--border-strong)]"}`;

  return (
    <div className="flex items-center gap-2 min-w-0" data-tour="accounts-bar">
      <div className="flex-shrink-0 empty:hidden"><HolderFilter value={holder} onChange={setHolder} /></div>
      <div className="flex items-center gap-2 overflow-x-auto min-w-0 py-1 -my-1 pr-1 [scrollbar-width:none]" role="group" aria-label="Contas">
        {isLoading ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-40 rounded-[11px]" />)
        ) : isError ? (
          <button onClick={() => refetch()} className={`${chip(false)} text-[var(--danger)]`}>Não deu para carregar as contas. Tentar de novo</button>
        ) : (
          <>
            {visible.length > 1 && (
              <button onClick={() => setActive(null)} aria-pressed={!activeId} className={chip(!activeId)}>
                Todas <span className="tabular-nums font-semibold">{mask(formatBRL(total))}</span>
              </button>
            )}
            {visible.map((a) => (
              <button key={a.id} onClick={() => setActive(a.id === activeId ? null : a.id)} aria-pressed={a.id === activeId} className={chip(a.id === activeId)} title={a.include_in_total ? undefined : "Fora do total"}>
                <span className="w-2 h-2 rounded-full" style={{ background: accountColor(a, accounts.indexOf(a)) }} aria-hidden />
                <span className="max-w-[140px] truncate">{a.name}</span>
                <span className={`tabular-nums font-semibold ${a.balance < 0 ? "text-[var(--danger)]" : ""}`}>{mask(formatBRL(a.balance))}</span>
              </button>
            ))}
            {visible.length === 0 && (
              <button onClick={() => setCreating(true)} className={chip(false)}><Plus size={15} /> Cadastrar conta</button>
            )}
          </>
        )}
      </div>
      {visible.length > 0 && (
        <Link href="/finances/contas" className="flex items-center gap-1 h-10 px-2 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap">
          Extratos <ArrowUpRight size={14} aria-hidden />
        </Link>
      )}
      {creating && <AccountModal onClose={() => setCreating(false)} />}
    </div>
  );
}
