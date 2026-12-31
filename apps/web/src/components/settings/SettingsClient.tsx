"use client";

import { ErrorState } from "@/components/ui/ErrorState";
import { useSettings } from "@/hooks/useSettings";
import { AppearanceSection } from "./AppearanceSection";
import { DataSection } from "./DataSection";
import { ProfileSection } from "./ProfileSection";
import { SecuritySection } from "./SecuritySection";
import { AiSection, QuotesSection } from "./ServicesSections";

/** Os blocos se distribuem em até três colunas conforme a largura. Cada
 *  mudança vale na hora; só o que precisa de senha ou texto tem botão. */
export function SettingsClient() {
  const { isError, refetch } = useSettings();
  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 lg:columns-2 min-[1700px]:columns-3 gap-4 [&>*]:mb-4 [&>*]:break-inside-avoid">
      <ProfileSection />
      <SecuritySection />
      <AppearanceSection />
      {isError ? <ErrorState title="Não foi possível carregar cotações e IA" onRetry={refetch} /> : <><AiSection /><QuotesSection /></>}
      <DataSection />
    </div>
  );
}
