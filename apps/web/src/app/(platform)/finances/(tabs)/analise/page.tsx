import type { Metadata } from "next";
import { AnalyticsClient } from "@/components/finances/AnalyticsClient";

export const metadata: Metadata = { title: "Análise de gastos" };

export default function FinanceAnalyticsPage() {
  return <AnalyticsClient />;
}
