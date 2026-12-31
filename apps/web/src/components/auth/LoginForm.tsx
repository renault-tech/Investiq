"use client";

import { FormEvent, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { apiErrorMessage } from "@/lib/api-error";
import { login, loginWithCode, UserProfile } from "@/lib/auth-api";
import { safeNext } from "@/lib/session-hint";
import { useUserStore } from "@/store/useUserStore";
import { AUTH_LINK, AuthHeading, FormError } from "./AuthHeading";
import { CodeField } from "./CodeField";

export function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const setUser = useUserStore((s) => s.setUser);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ticket, setTicket] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function enter(user: UserProfile) {
    setUser(user);
    router.replace(safeNext(next));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await login(email.trim(), password);
      if ("user" in result) return enter(result.user);
      setTicket(result.ticket);
    } catch (err) {
      setError(apiErrorMessage(err, "Não foi possível entrar agora. Confira sua conexão e tente de novo."));
    }
    setLoading(false);
  }

  if (ticket) {
    return <SecondStep ticket={ticket} onEnter={enter} onBack={(message) => { setTicket(null); setPassword(""); setError(message ?? ""); }} />;
  }

  return (
    <>
      <AuthHeading title="Entrar">{next ? "Sua sessão terminou. Entre de novo para continuar de onde parou." : null}</AuthHeading>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Input label="E-mail" type="email" autoComplete="email" inputMode="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordInput
          label="Senha"
          autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}
        />
        <FormError>{error}</FormError>
        <Button type="submit" loading={loading} className="mt-1 h-11">Entrar</Button>
      </form>
      <div className="mt-6 flex flex-wrap justify-between gap-x-6 gap-y-2 text-[13.5px] text-[var(--text-secondary)]">
        <span>Primeira vez aqui? <Link href="/register" className={AUTH_LINK}>Criar conta</Link></span>
        <Link href="/forgot-password" className="hover:text-[var(--text-primary)]">Esqueci minha senha</Link>
      </div>
    </>
  );
}

function SecondStep({ ticket, onEnter, onBack }: {
  ticket: string; onEnter: (user: UserProfile) => void; onBack: (message?: string) => void;
}) {
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function send(value: string) {
    setError("");
    setLoading(true);
    try {
      onEnter(await loginWithCode(ticket, value));
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      // 401 aqui é o bilhete de cinco minutos vencido, não um código errado.
      if (status === 401) return onBack(apiErrorMessage(err, "O tempo acabou. Entre de novo com a senha."));
      setError(apiErrorMessage(err, "Não foi possível conferir o código. Tente de novo."));
      setCode("");
      setLoading(false);
    }
  }

  function change(value: string) {
    setCode(value);
    if (!recovery && value.length === 6 && !loading) send(value);
  }

  return (
    <>
      <AuthHeading title="Confirme que é você">
        {recovery ? "Digite um dos códigos que você guardou ao ligar a verificação." : "Abra o aplicativo autenticador e digite o código de seis números."}
      </AuthHeading>
      <form onSubmit={(e) => { e.preventDefault(); send(code); }} className="flex flex-col gap-4">
        <CodeField value={code} onChange={change} recovery={recovery} />
        <FormError>{error}</FormError>
        <Button type="submit" loading={loading} disabled={code.length < 6} className="mt-1 h-11">Confirmar</Button>
      </form>
      <div className="mt-6 flex flex-wrap justify-between gap-x-6 gap-y-2 text-[13.5px]">
        <button type="button" onClick={() => { setRecovery(!recovery); setCode(""); setError(""); }} className={AUTH_LINK}>
          {recovery ? "Usar o aplicativo" : "Estou sem o celular"}
        </button>
        <button type="button" onClick={() => onBack()} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Voltar</button>
      </div>
    </>
  );
}
