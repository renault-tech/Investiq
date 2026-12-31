import type { Metadata } from "next";
import { TraderClient } from "@/components/trader/TraderClient";

export const metadata: Metadata = { title: "Trader" };

export default function TraderPage() {
  return <TraderClient />;
}
