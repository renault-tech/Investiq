"use client";

import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Menu, MenuItem } from "@/components/ui/Menu";
import { Panel } from "@/components/ui/Panel";
import { useUserStore } from "@/store/useUserStore";
import { ChangePasswordModal } from "./ChangePasswordModal";
import { SessionsSection } from "./SessionsSection";
import { SettingRow } from "./SettingRow";
import { DisableTwoFactorModal, EnableTwoFactorModal, RenewCodesModal } from "./TwoFactorModals";

type Dialog = "password" | "enable" | "disable" | "codes" | null;

export function SecuritySection() {
  const user = useUserStore((s) => s.user);
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const on = user?.two_factor_enabled ?? false;
  const left = user?.recovery_codes_left ?? 0;

  return (
    <Panel title="Segurança" data-tour="settings-security">
      <SettingRow
        label={<>Verificação em duas etapas{on && <span className="ml-2 text-[12.5px] text-[var(--accent)]">Ligada</span>}</>}
        hint={on
          ? left > 2 ? `${left} códigos de recuperação disponíveis.` : <span className="text-[var(--warning)]">{left === 0 ? "Acabaram os códigos de recuperação." : `Restam só ${left} códigos de recuperação.`} Gere outros.</span>
          : "Além da senha, o app pede um código do seu celular para entrar."}
      >
        {on ? (
          <Menu align="end" trigger={<Button size="sm" variant="secondary" aria-label="Opções da verificação em duas etapas"><MoreHorizontal size={16} /></Button>}>
            <MenuItem onSelect={() => setDialog("codes")}>Gerar novos códigos</MenuItem>
            <MenuItem danger onSelect={() => setDialog("disable")}>Desligar</MenuItem>
          </Menu>
        ) : (
          <Button size="sm" disabled={!user} onClick={() => setDialog("enable")}>Ativar</Button>
        )}
      </SettingRow>
      <SettingRow label="Senha"><Button size="sm" variant="secondary" onClick={() => setDialog("password")}>Trocar senha</Button></SettingRow>
      <div className="pt-4 border-t border-[var(--border)]">
        <h3 className="mb-3 text-[14px]">Aparelhos conectados</h3>
        <SessionsSection />
      </div>
      {dialog === "password" && <ChangePasswordModal onClose={close} />}
      {dialog === "enable" && <EnableTwoFactorModal onClose={close} />}
      {dialog === "disable" && <DisableTwoFactorModal onClose={close} />}
      {dialog === "codes" && <RenewCodesModal onClose={close} />}
    </Panel>
  );
}
