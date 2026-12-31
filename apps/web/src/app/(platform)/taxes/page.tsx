import type { Metadata } from "next";
import { TaxesClient } from "@/components/taxes/TaxesClient";

export const metadata: Metadata = { title: "Impostos e IR" };

export default function TaxesPage() {
  return <TaxesClient />;
}
