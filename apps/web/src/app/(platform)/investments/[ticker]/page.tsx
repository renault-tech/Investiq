import type { Metadata } from "next";
import { AssetClient } from "@/components/asset/AssetClient";

interface AssetPageProps {
  params: Promise<{ ticker: string }>;
}

export async function generateMetadata({ params }: AssetPageProps): Promise<Metadata> {
  return { title: decodeURIComponent((await params).ticker).toUpperCase() };
}

export default async function AssetPage({ params }: AssetPageProps) {
  const { ticker } = await params;
  return <AssetClient ticker={decodeURIComponent(ticker).toUpperCase()} />;
}
