"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { hasSessionHint } from "@/lib/session-hint";

/** Quem já entrou neste navegador vai direto para o app. */
export function ReturningVisitor() {
  const router = useRouter();
  useEffect(() => { if (hasSessionHint()) router.replace("/overview"); }, [router]);
  return null;
}
