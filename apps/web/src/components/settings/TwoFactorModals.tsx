"use client";

import { ReactNode, useState } from "react";
import dynamic from "next/dynamic";
import { Check, Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { CodeField } from "@/components/auth/CodeField";
import { FormError } from "@/components/auth/AuthHeading";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiErrorMessage } from "@/lib/api-error";
import { disableTwoFactor, enableTwoFactor, renewRecoveryCodes, startTwoFactor } from "@/lib/auth-api";
import { downloadBlob } from "@/lib/download";
import { useReloadProfile } from "@/hooks/useProfile";

const QRCode = dynamic(() => import("qrcode.react").then((m) => m.QRCodeSVG), {
  ssr: false, loading: () => <Skeleton className="w-[176px] h-[176px]" />,
});

const FALLBACK = "Não foi possível agora. Tente de novo.";

/** Moldura de um passo: conteúdo, erro e um botão que envia o formulário. */
function Step({ title, description, action, busy, disabled, danger, error, onSubmit, onClose, children }: {
  title: string; description?: string; action: string; busy: boolean; disabled: boolean; danger?: boolean; error: string;
  onSubmit: () => void; onClose: () => void; children: ReactNode;
}) {
  return (
    <Modal
      title={title}
      description={description}
      onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="duas-etapas" variant={danger ? "danger" : "primary"} loading={busy} disabled={disabled}>{action}</Button>
      </>}
    >
      <form id="duas-etapas" onSubmit={(e) => { e.preventDefault(); if (!disabled) onSubmit(); }} className="flex flex-col gap-4">
        {children}
        <FormError>{error}</FormError>
      </form>
    </Modal>
  );
}

function useStep() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await task(); } catch (err) { setError(apiErrorMessage(err, FALLBACK)); }
    setBusy(false);
  }
  return { busy, error, run };
}

export function EnableTwoFactorModal({ onClose }: { onClose: () => void }) {
  const reload = useReloadProfile();
  const { busy, error, run } = useStep();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);

  if (codes) return <RecoveryCodes codes={codes} title="Verificação ligada" onClose={onClose} />;

  if (!setup) {
    return (
      <Step title="Verificação em duas etapas" description="Primeiro, confirme sua senha." action="Continuar" onClose={onClose}
        busy={busy} error={error} disabled={!password} onSubmit={() => run(async () => setSetup(await startTwoFactor(password)))}>
        <PasswordInput label="Senha" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      </Step>
    );
  }

  return (
    <Step title="Leia o código com o aplicativo" action="Ligar verificação" onClose={onClose} busy={busy} error={error} disabled={code.length !== 6}
      onSubmit={() => run(async () => { setCodes(await enableTwoFactor(code)); await reload(); })}>
      <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
        Use Google Authenticator, Microsoft Authenticator, 1Password ou outro autenticador. No celular, <a href={setup.otpauth_uri} className="text-[var(--accent)] underline underline-offset-2">abra direto no aplicativo</a>.
      </p>
      <div className="flex flex-wrap items-center gap-5">
        {/* Fundo branco nos dois temas: leitores não entendem QR code claro sobre escuro. */}
        <div className="p-3.5 rounded-[14px] bg-white"><QRCode value={setup.otpauth_uri} size={176} level="M" title="QR code da verificação em duas etapas" /></div>
        <div className="flex-1 min-w-[180px]">
          <p className="text-[12.5px] text-[var(--text-muted)]">Não consegue ler? Digite esta chave no aplicativo:</p>
          <p className="mt-1.5 font-mono text-[13.5px] leading-relaxed break-words select-all">{setup.secret.match(/.{1,4}/g)!.join(" ")}</p>
        </div>
      </div>
      <CodeField label="Código que apareceu" value={code} onChange={setCode} />
    </Step>
  );
}

export function DisableTwoFactorModal({ onClose }: { onClose: () => void }) {
  const reload = useReloadProfile();
  const { busy, error, run } = useStep();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  return (
    <Step title="Desligar a verificação" description="A senha volta a ser a única proteção da conta." action="Desligar" danger onClose={onClose}
      busy={busy} error={error} disabled={!password || code.length < 6}
      onSubmit={() => run(async () => { await disableTwoFactor(password, code); await reload(); toast.success("Verificação em duas etapas desligada."); onClose(); })}>
      <PasswordInput label="Senha" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      <CodeField label="Código do aplicativo ou de recuperação" recovery autoFocus={false} value={code} onChange={setCode} />
    </Step>
  );
}

export function RenewCodesModal({ onClose }: { onClose: () => void }) {
  const reload = useReloadProfile();
  const { busy, error, run } = useStep();
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  if (codes) return <RecoveryCodes codes={codes} title="Novos códigos" onClose={onClose} />;
  return (
    <Step title="Gerar novos códigos" description="Os códigos antigos deixam de valer." action="Gerar" onClose={onClose} busy={busy} error={error} disabled={code.length !== 6}
      onSubmit={() => run(async () => { setCodes(await renewRecoveryCodes(code)); await reload(); })}>
      <CodeField value={code} onChange={setCode} />
    </Step>
  );
}

function RecoveryCodes({ codes, title, onClose }: { codes: string[]; title: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `Códigos de recuperação do InvestIQ\nCada um funciona uma vez.\n\n${codes.join("\n")}\n`;
  return (
    <Modal title={title} description="Guarde estes códigos fora do celular. Eles não aparecem de novo." onClose={onClose}
      footer={<Button onClick={onClose}>Já guardei</Button>}>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-[12px] border border-[var(--border)] bg-[var(--surface-2)] px-5 py-4 font-mono text-[14.5px] select-all">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">Se perder o celular, use um deles no lugar do código do aplicativo. Cada um vale uma vez.</p>
      <div className="mt-4 flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => toast.error("O navegador bloqueou a cópia."))}>
          {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copiado" : "Copiar"}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => downloadBlob(new Blob([text], { type: "text/plain" }), "codigos-investiq.txt")}><Download size={15} /> Baixar</Button>
      </div>
    </Modal>
  );
}
