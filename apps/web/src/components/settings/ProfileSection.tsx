"use client";

import { FormEvent, useEffect, useState } from "react";
import { BadgeCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Panel";
import { resendVerification } from "@/lib/auth-api";
import { useUpdateProfile } from "@/hooks/useProfile";
import { useUserStore } from "@/store/useUserStore";
import { SettingRow } from "./SettingRow";

export function ProfileSection() {
  const user = useUserStore((s) => s.user);
  const update = useUpdateProfile();
  const [name, setName] = useState(user?.full_name ?? "");
  const [sent, setSent] = useState(false);
  // O usuário chega depois da tela quando ela é recarregada.
  useEffect(() => setName(user?.full_name ?? ""), [user?.full_name]);

  const trimmed = name.trim();
  function submit(e: FormEvent) {
    e.preventDefault();
    if (trimmed) update.mutate(trimmed);
  }

  return (
    <Panel title="Perfil">
      <form onSubmit={submit} className="flex items-end gap-2 pb-3.5">
        <div className="flex-1"><Input label="Nome" autoComplete="name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <Button type="submit" variant="secondary" loading={update.isPending} disabled={!trimmed || trimmed === (user?.full_name ?? "")}>Salvar</Button>
      </form>
      <SettingRow
        label={<span className="inline-flex items-center gap-1.5 break-all">{user?.email}{user?.is_verified && <BadgeCheck size={16} aria-label="Confirmado" className="text-[var(--accent)] flex-shrink-0" />}</span>}
        hint={user && !user.is_verified && user.can_verify_email
          ? sent ? "Enviamos um link. Abra o e-mail para confirmar." : "Confirme para poder recuperar a conta se esquecer a senha."
          : "É com ele que você entra."}
      >
        {user && !user.is_verified && user.can_verify_email && !sent && (
          <Button size="sm" variant="secondary" onClick={() => { setSent(true); resendVerification().catch(() => setSent(false)); }}>Confirmar e-mail</Button>
        )}
      </SettingRow>
    </Panel>
  );
}
