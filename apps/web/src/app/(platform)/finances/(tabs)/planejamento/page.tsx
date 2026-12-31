import type { Metadata } from "next";
import { PlanningClient } from "@/components/finances/PlanningClient";

export const metadata: Metadata = { title: "Planejamento" };

export default function PlanningPage() {
  return <PlanningClient />;
}
