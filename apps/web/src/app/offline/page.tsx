"use client";

import { StatusPage } from "@/components/layout/StatusPage";
import { Button } from "@/components/ui/Button";

export default function OfflinePage() {
  return (
    <StatusPage title="Você está sem internet" action={<Button onClick={() => window.location.reload()}>Tentar de novo</Button>}>
      O InvestIQ precisa de conexão para mostrar valores atualizados. Assim que ela voltar, é só recarregar.
    </StatusPage>
  );
}
