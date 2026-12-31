import { Suspense } from "react";
import { AccountsClient } from "@/components/accounts/AccountsClient";

export default function AccountsPage() {
  return <Suspense><AccountsClient /></Suspense>;
}
