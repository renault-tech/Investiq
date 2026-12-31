import type { Metadata } from "next";
import { GoalsClient } from "@/components/goals/GoalsClient";

export const metadata: Metadata = { title: "Metas" };

export default function GoalsPage() {
  return <GoalsClient />;
}
