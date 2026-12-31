import type { Metadata } from "next";
import { OverviewClient } from "@/components/overview/OverviewClient";

export const metadata: Metadata = { title: "Visão geral" };

export default function OverviewPage() {
  return <OverviewClient />;
}
