import { Suspense } from "react";
import { CardsClient } from "@/components/cards/CardsClient";

export default function CardsPage() {
  return <Suspense><CardsClient /></Suspense>;
}
