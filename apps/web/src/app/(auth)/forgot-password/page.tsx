"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { AUTH_LINK, AuthHeading, FormError } from "@/components/auth/AuthHeading";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { apiErrorMessage } from "@/lib/api-error";
import { forgotPassword } from "@/lib/auth-api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      // A resposta é a mesma exista ou não a conta, para não revelar cadastros.
      await forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(apiErrorMessage(err, "Não foi possível enviar agora. Confira sua conexão e tente de novo."));
    }
    setLoading(false);
  }

  return sent ? (
    <>
      <AuthHeading title="Veja seu e-mail">
        Se houver uma conta com {email}, o link para criar outra senha chega em alguns minutos e vale por uma hora.
      </AuthHeading>
      <p className="text-[13.5px] text-[var(--text-secondary)]">
        Não chegou? Olhe a caixa de spam ou <button type="button" onClick={() => setSent(false)} className={AUTH_LINK}>tente outro e-mail</button>.
      </p>
      <p className="mt-6 text-[13.5px]"><Link href="/login" className={AUTH_LINK}>Voltar para o login</Link></p>
    </>
  ) : (
    <>
      <AuthHeading title="Esqueceu a senha?">Informe o e-mail da conta. Enviamos um link para você criar outra.</AuthHeading>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Input label="E-mail" type="email" autoComplete="email" inputMode="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
        <FormError>{error}</FormError>
        <Button type="submit" loading={loading} className="mt-1 h-11">Enviar link</Button>
      </form>
      <p className="mt-6 text-[13.5px]"><Link href="/login" className={AUTH_LINK}>Voltar para o login</Link></p>
    </>
  );
}
