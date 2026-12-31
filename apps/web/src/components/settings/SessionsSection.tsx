"use client";

import { useState } from "react";
import { Laptop, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useSessions, useRevokeSession, useRevokeOtherSessions } from "@/hooks/useSessions";
import { relativeDay } from "@/lib/dates";

const FEW = 3;

/** Aparelhos com a conta aberta: este primeiro, depois os mais recentes. */
export function SessionsSection() {
  const { data: sessions = [], isLoading, isError, refetch } = useSessions();
  const revoke = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const [showAll, setShowAll] = useState(false);

  if (isLoading) return <Skeleton className="h-28 w-full" />;
  if (isError) return <ErrorState title="Não foi possível listar os aparelhos" onRetry={refetch} />;

  const ordered = [...sessions].sort((a, b) => Number(b.is_current) - Number(a.is_current) || b.created_at.localeCompare(a.created_at));
  const visible = showAll ? ordered : ordered.slice(0, FEW);

  return (
    <>
      <ul className="divide-y divide-[var(--border)]">
        {visible.map((s) => {
          const Icon = /android|ios/i.test(s.device_info ?? "") ? Smartphone : Laptop;
          const day = new Date(s.created_at);
          const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
          return (
            <li key={s.id} className="flex items-center gap-3 py-2.5 first:pt-0">
              <Icon size={18} aria-hidden className="text-[var(--text-muted)] flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] truncate">{s.device_info ?? "Aparelho não identificado"}</p>
                <p className="text-[12.5px] text-[var(--text-muted)] truncate">
                  {s.is_current ? <span className="text-[var(--accent)]">Este aparelho</span> : `Ativo desde ${relativeDay(iso)}`}
                  {s.ip_address && `, IP ${s.ip_address}`}
                </p>
              </div>
              {!s.is_current && (
                <Button size="sm" variant="ghost" onClick={() => revoke.mutate(s.id)} disabled={revoke.isPending} aria-label={`Desconectar ${s.device_info ?? "aparelho"}`}>
                  Desconectar
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {ordered.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" loading={revokeOthers.isPending} onClick={() => revokeOthers.mutate()}>Desconectar todos os outros</Button>
          {ordered.length > FEW && (
            <Button size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>{showAll ? "Mostrar menos" : `Ver os ${ordered.length}`}</Button>
          )}
        </div>
      )}
    </>
  );
}
