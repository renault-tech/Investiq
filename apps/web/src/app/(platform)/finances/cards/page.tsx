import type { Metadata } from "next";
import { Suspense } from "react";
import { CardsClient } from "@/components/cards/CardsClient";

export const metadata: Metadata = { title: "Cartões" };

export default function CardsPage() {
  return <Suspense><CardsClient /></Suspense>;
}
