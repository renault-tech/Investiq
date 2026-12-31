"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { apiErrorMessage } from "@/lib/api-error";
import { login, register } from "@/lib/auth-api";
import { passwordProblem } from "@/lib/password";
import { useUserStore } from "@/store/useUserStore";
import { AUTH_LINK, AuthHeading, FormError } from "./AuthHeading";

export function RegisterForm() {
  const router = useRouter();
  const setUser = useUserStore((s) => s.setUser);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const problem = passwordProblem(password, email);
    setPasswordError(problem ?? "");
    if (problem) return;
    setLoading(true);
    try {
      await register({ email: email.trim(), password, full_name: fullName.trim() || null });
      const result = await login(email.trim(), password);
      if ("user" in result) {
        setUser(result.user);
        router.replace("/overview");
        return;
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Não foi possível criar a conta agora. Confira sua conexão e tente de novo."));
    }
    setLoading(false);
  }

  return (
    <>
      <AuthHeading title="Criar conta">Leva um minuto. Depois você importa o extrato do banco ou começa do zero.</AuthHeading>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Input label="Como podemos chamar você" autoComplete="name" maxLength={200} autoFocus value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <Input label="E-mail" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordInput
          label="Senha" autoComplete="new-password" maxLength={72} required value={password} error={passwordError}
          hint="Pelo menos 8 caracteres. Uma frase curta funciona bem."
          onChange={(e) => { setPassword(e.target.value); setPasswordError(""); }}
        />
        <FormError>{error}</FormError>
        <Button type="submit" loading={loading} className="mt-1 h-11">Criar conta</Button>
        <p className="text-[12.5px] leading-relaxed text-[var(--text-muted)]">
          Ao criar a conta você aceita os <Link href="/termos" className="underline underline-offset-2 hover:text-[var(--text-primary)]">termos de uso</Link> e
          a <Link href="/privacidade" className="underline underline-offset-2 hover:text-[var(--text-primary)]">política de privacidade</Link>.
        </p>
      </form>
      <p className="mt-6 text-[13.5px] text-[var(--text-secondary)]">Já tem conta? <Link href="/login" className={AUTH_LINK}>Entrar</Link></p>
    </>
  );
}
