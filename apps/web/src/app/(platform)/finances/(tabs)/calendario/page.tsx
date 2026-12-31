import type { Metadata } from "next";
import { CalendarClient } from "@/components/finances/CalendarClient";

export const metadata: Metadata = { title: "Calendário de contas" };

export default function CalendarPage() {
  return <CalendarClient />;
}
