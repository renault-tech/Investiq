"use client";

import { useEffect } from "react";
import { StatusPage } from "@/components/layout/StatusPage";
import { Button } from "@/components/ui/Button";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <StatusPage
      title="Algo quebrou nesta tela"
      action={<>
        <Button onClick={reset}>Tentar de novo</Button>
        <Button variant="secondary" onClick={() => window.location.assign("/overview")}>Ir para a visão geral</Button>
      </>}
    >
      Seus dados estão salvos. Se continuar acontecendo, conte para nós em “Enviar feedback”, no menu da conta.
    </StatusPage>
  );
}
