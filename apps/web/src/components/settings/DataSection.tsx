"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CodeField } from "@/components/auth/CodeField";
import { FormError } from "@/components/auth/AuthHeading";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Panel } from "@/components/ui/Panel";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { clearAccessToken } from "@/lib/api-client";
import { apiErrorMessage } from "@/lib/api-error";
import { deleteAccount, exportMyData } from "@/lib/auth-api";
import { todayISO } from "@/lib/dates";
import { downloadBlob } from "@/lib/download";
import { rememberSession } from "@/lib/session-hint";
import { useUserStore } from "@/store/useUserStore";
import { SettingRow } from "./SettingRow";

export function DataSection() {
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function download() {
    setExporting(true);
    try {
      downloadBlob(await exportMyData(), `investiq-meus-dados-${todayISO()}.json`);
    } catch {
      toast.error("Não foi possível gerar o arquivo. Tente de novo.");
    }
    setExporting(false);
  }

  return (
    <Panel title="Seus dados">
      <SettingRow label="Baixar uma cópia" hint="Contas, lançamentos, cartões, metas e investimentos num arquivo JSON.">
        <Button size="sm" variant="secondary" loading={exporting} onClick={download}>Baixar</Button>
      </SettingRow>
      <SettingRow label="Apagar a conta" hint="Remove tudo na hora. Não tem volta.">
        <Button size="sm" variant="danger-ghost" onClick={() => setDeleting(true)}>Apagar conta</Button>
      </SettingRow>
      {deleting && <DeleteAccountModal onExport={download} exporting={exporting} onClose={() => setDeleting(false)} />}
    </Panel>
  );
}

function DeleteAccountModal({ onExport, exporting, onClose }: { onExport: () => void; exporting: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const twoFactor = useUserStore((s) => s.user?.two_factor_enabled ?? false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError("");
    setBusy(true);
    try {
      await deleteAccount(password, twoFactor ? code : undefined);
      clearAccessToken();
      rememberSession(false);
      queryClient.clear();
      window.location.assign("/");
    } catch (err) {
      setError(apiErrorMessage(err, "Não foi possível apagar agora. Tente de novo."));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Apagar a conta"
      description="Contas, cartões, lançamentos, metas, carteiras e relatórios somem para sempre."
      onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="apagar-conta" variant="danger" loading={busy} disabled={!password || (twoFactor && code.length < 6)}>Apagar tudo</Button>
      </>}
    >
      <form id="apagar-conta" onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex flex-col gap-4">
        <div><Button type="button" size="sm" variant="secondary" loading={exporting} onClick={onExport}>Baixar uma cópia antes</Button></div>
        <PasswordInput label="Sua senha" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {twoFactor && <CodeField label="Código do aplicativo ou de recuperação" recovery autoFocus={false} value={code} onChange={setCode} />}
        <FormError>{error}</FormError>
      </form>
    </Modal>
  );
}
