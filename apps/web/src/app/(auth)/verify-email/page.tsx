"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AUTH_LINK, AuthHeading } from "@/components/auth/AuthHeading";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiErrorMessage } from "@/lib/api-error";
import { verifyEmail } from "@/lib/auth-api";

function VerifyEmail() {
  const token = useSearchParams().get("token");
  const [error, setError] = useState<string | null>(token ? null : "Abra o link direto do e-mail, sem copiar só um pedaço.");
  const [done, setDone] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    verifyEmail(token)
      .then(() => setDone(true))
      .catch((err) => setError(apiErrorMessage(err, "Não foi possível confirmar agora. Tente abrir o link de novo.")));
  }, [token]);

  if (!done && !error) return <Skeleton className="h-24 w-full" />;
  return (
    <>
      <AuthHeading title={done ? "E-mail confirmado" : "Não deu para confirmar"}>
        {done ? "Se um dia você esquecer a senha, é por ele que devolvemos o acesso." : error}
      </AuthHeading>
      <Link href="/overview" className={`text-[13.5px] ${AUTH_LINK}`}>Ir para o app</Link>
    </>
  );
}

export default function VerifyEmailPage() {
  return <Suspense><VerifyEmail /></Suspense>;
}
