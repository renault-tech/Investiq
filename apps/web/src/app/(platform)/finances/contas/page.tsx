import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountsClient } from "@/components/accounts/AccountsClient";

export const metadata: Metadata = { title: "Contas" };

export default function AccountsPage() {
  return <Suspense><AccountsClient /></Suspense>;
}
