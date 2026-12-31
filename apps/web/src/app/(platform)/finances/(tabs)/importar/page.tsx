import type { Metadata } from "next";
import { ImportClient } from "@/components/finances/ImportClient";

export const metadata: Metadata = { title: "Importar extrato" };

export default function ImportPage() {
  return <ImportClient />;
}
