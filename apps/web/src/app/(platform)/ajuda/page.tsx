import type { Metadata } from "next";
import { HelpClient } from "@/components/help/HelpClient";

export const metadata: Metadata = { title: "Ajuda" };

export default function HelpPage() {
  return <HelpClient />;
}
