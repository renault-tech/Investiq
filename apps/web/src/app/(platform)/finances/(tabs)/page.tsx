import type { Metadata } from "next";
import { FinancesClient } from "@/components/finances/FinancesClient";

export const metadata: Metadata = { title: "Finanças" };

export default function FinancesPage() {
  return <FinancesClient />;
}
