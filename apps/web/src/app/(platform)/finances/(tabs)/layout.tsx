import { FinanceTabs } from "@/components/finances/FinanceTabs";

export default function FinancesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FinanceTabs />
      {children}
    </>
  );
}
