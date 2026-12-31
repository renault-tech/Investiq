"use client";

import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AUTH_LINK, AuthHeading, FormError } from "@/components/auth/AuthHeading";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { apiErrorMessage } from "@/lib/api-error";
import { resetPassword } from "@/lib/auth-api";
import { passwordProblem } from "@/lib/password";

function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const problem = passwordProblem(password);
    setPasswordError(problem ?? "");
    if (problem || !token) return;
    setLoading(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(apiErrorMessage(err, "Não foi possível trocar a senha agora. Tente de novo."));
    }
    setLoading(false);
  }

  if (!token) {
    return (
      <>
        <AuthHeading title="Link incompleto">Abra o link direto do e-mail, sem copiar só um pedaço, ou peça outro.</AuthHeading>
        <Link href="/forgot-password" className={`text-[13.5px] ${AUTH_LINK}`}>Pedir outro link</Link>
      </>
    );
  }
  if (done) {
    return (
      <>
        <AuthHeading title="Senha trocada">Por segurança, a conta saiu de todos os aparelhos. Entre com a senha nova.</AuthHeading>
        <Button className="h-11" onClick={() => router.push("/login")}>Entrar</Button>
      </>
    );
  }
  return (
    <>
      <AuthHeading title="Crie uma nova senha" />
      <form onSubmit={submit} className="flex flex-col gap-4">
        <PasswordInput
          label="Nova senha" autoComplete="new-password" autoFocus maxLength={72} required value={password} error={passwordError}
          hint="Pelo menos 8 caracteres. Uma frase curta funciona bem."
          onChange={(e) => { setPassword(e.target.value); setPasswordError(""); }}
        />
        <FormError>{error}</FormError>
        <Button type="submit" loading={loading} className="mt-1 h-11">Trocar senha</Button>
      </form>
      <p className="mt-6 text-[13.5px]"><Link href="/forgot-password" className={AUTH_LINK}>Pedir outro link</Link></p>
    </>
  );
}

export default function ResetPasswordPage() {
  return <Suspense><ResetPasswordForm /></Suspense>;
}
