import type { Metadata } from "next";
import Link from "next/link";
import { STATUS_LINK, StatusPage } from "@/components/layout/StatusPage";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <StatusPage title="Esta página não existe" action={<Link href="/overview" className={STATUS_LINK}>Ir para a visão geral</Link>}>
      O endereço pode ter mudado ou ter sido digitado errado.
    </StatusPage>
  );
}
