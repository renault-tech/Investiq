"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Landmark, Plus } from "lucide-react";
import { useAccounts, useArchiveAccount } from "@/hooks/useAccounts";
import { useMask } from "@/hooks/useMask";
import { ACCOUNT_TYPE_LABELS, type Account } from "@/lib/accounts-api";
import { accountColor } from "@/lib/card-look";
import { matchesHolder } from "@/lib/holders";
import { todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { useHolderScope } from "@/store/useFinanceScopeStore";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { ErrorState } from "@/components/ui/ErrorState";
import { Panel } from "@/components/ui/Panel";
import { Skeleton } from "@/components/ui/Skeleton";
import { AccountModal } from "@/components/finances/AccountModal";
import { HolderFilter } from "@/components/finances/HolderSelect";
import { AdjustBalanceModal } from "./AdjustBalanceModal";
import { StatementPanel } from "./StatementPanel";

type Dialog = "new" | "edit" | "adjust" | "archive";

export function AccountsClient() {
  const router = useRouter();
  const params = useSearchParams();
  const mask = useMask();
  const { data: all = [], isLoading, isError, refetch } = useAccounts();
  const [holder, setHolder] = useHolderScope();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const archive = useArchiveAccount();

  const accounts = all.filter((a) => a.is_active && matchesHolder(a.holder, holder));
  const month = params.get("mes") ?? todayISO().slice(0, 7);
  const total = accounts.filter((a) => a.include_in_total).reduce((s, a) => s + a.balance, 0);
  // Com mais de um titular à vista, a lista vem separada por pessoa.
  const groups = [...new Set(accounts.map((a) => a.holder ?? ""))].sort().map((h) => ({ holder: h, items: accounts.filter((a) => (a.holder ?? "") === h) }));
  const account = accounts.find((a) => a.id === params.get("conta")) ?? groups[0]?.items[0];

  const go = (next: { conta?: string; mes?: string }) => {
    const query = new URLSearchParams({ conta: next.conta ?? account?.id ?? "", mes: next.mes ?? month });
    router.replace(`/finances/contas?${query}`, { scroll: false });
  };
  const close = () => setDialog(null);

  const row = (a: Account) => {
    const active = a.id === account?.id;
    return (
      <li key={a.id} className="flex-shrink-0 w-[220px] lg:w-auto">
        <button
          onClick={() => go({ conta: a.id })}
          aria-pressed={active}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[12px] border text-left transition-colors ${
            active ? "bg-[var(--surface-3)] border-[var(--border)]" : "border-[var(--border)] lg:border-transparent hover:bg-[var(--surface-2)]"}`}
        >
          <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: accountColor(a, all.indexOf(a)) }} aria-hidden />
          <span className="flex-1 min-w-0">
            <span className="block text-[14px] font-medium truncate">{a.name}</span>
            <span className="block text-[12.5px] text-[var(--text-muted)] truncate">
              {a.institution && a.institution !== a.name ? a.institution : ACCOUNT_TYPE_LABELS[a.account_type]}{!a.include_in_total && ", fora do total"}
            </span>
          </span>
          <span className={`tabular-nums text-[13.5px] font-semibold ${a.balance < 0 ? "text-[var(--danger)]" : ""}`}>{mask(formatBRL(a.balance))}</span>
        </button>
      </li>
    );
  };

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14">
      {isError ? (
        <ErrorState title="Não foi possível carregar as contas." onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]"><Skeleton className="h-72 rounded-[16px]" /><Skeleton className="h-[520px] rounded-[16px]" /></div>
      ) : all.length === 0 ? (
        <Panel className="py-14">
          <div className="mx-auto max-w-[52ch] flex flex-col items-center text-center">
            <Landmark size={26} className="text-[var(--text-secondary)]" aria-hidden />
            <h2 className="mt-3 text-[18px] font-semibold tracking-[-.01em]">Cadastre suas contas</h2>
            <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
              Uma por banco, mais o dinheiro vivo. O saldo se atualiza a cada lançamento e o extrato mostra como ele chegou ali.
            </p>
            <Button className="mt-5" onClick={() => setDialog("new")}><Plus size={16} /> Nova conta</Button>
          </div>
        </Panel>
      ) : (
        <div className="grid gap-5 items-start lg:grid-cols-[320px_minmax(0,1fr)]">
          <Panel className="lg:sticky lg:top-[116px]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[13px] text-[var(--text-secondary)]">Saldo total</h2>
                <p className={`text-[24px] leading-8 font-semibold tabular-nums tracking-[-.02em] ${total < 0 ? "text-[var(--danger)]" : ""}`}>{mask(formatBRL(total))}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setDialog("new")}><Plus size={15} /> Conta</Button>
            </div>
            <div className="mt-3 empty:hidden"><HolderFilter value={holder} onChange={setHolder} /></div>
            <div className="mt-3 -mx-2 flex lg:flex-col gap-3 overflow-x-auto px-2 pb-1">
              {groups.map((g) => (
                <div key={g.holder} className="contents lg:block">
                  {groups.length > 1 && <h3 className="hidden lg:block px-3 pb-1 text-[12.5px] text-[var(--text-muted)]">{g.holder || "Eu"}</h3>}
                  <ul className="flex lg:flex-col gap-2 lg:gap-0.5">{g.items.map(row)}</ul>
                </div>
              ))}
            </div>
            {accounts.length === 0 && <p className="py-6 text-center text-[13.5px] text-[var(--text-secondary)]">Nenhuma conta deste titular.</p>}
          </Panel>

          {account && (
            <StatementPanel
              key={account.id}
              account={account}
              color={accountColor(account, all.indexOf(account))}
              month={month}
              onMonth={(mes) => go({ mes })}
              onEdit={() => setDialog("edit")}
              onAdjust={() => setDialog("adjust")}
              onArchive={() => setDialog("archive")}
            />
          )}
        </div>
      )}

      {dialog === "new" && <AccountModal onClose={close} />}
      {dialog === "edit" && account && <AccountModal editing={account} onClose={close} />}
      {dialog === "adjust" && account && <AdjustBalanceModal account={account} onClose={close} />}
      {dialog === "archive" && account && (
        <ConfirmModal
          title="Arquivar conta"
          message={<>Arquivar <span className="font-medium text-[var(--text-primary)]">{account.name}</span>? Ela some das listas e do saldo total. Os lançamentos continuam no histórico.</>}
          confirmLabel="Arquivar"
          isPending={archive.isPending}
          onConfirm={() => archive.mutate(account.id, { onSuccess: () => { close(); router.replace("/finances/contas"); } })}
          onClose={close}
        />
      )}
    </div>
  );
}
