"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/Input";
import { Panel } from "@/components/ui/Panel";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { useSettings, usePatchSettings } from "@/hooks/useSettings";
import { ApiKeyField } from "./ApiKeyField";
import { SettingRow } from "./SettingRow";

const LINK = "text-[var(--accent)] underline-offset-2 hover:underline";

export function QuotesSection() {
  const { data: settings } = useSettings();
  const patch = usePatchSettings();
  return (
    <Panel title="Cotações">
      {!settings ? <Skeleton className="h-28 w-full" /> : (
        <>
          <SettingRow label="Fonte principal" hint="Se ela falhar, o app tenta a outra.">
            <Segmented ariaLabel="Fonte das cotações" value={settings.preferred_provider} onChange={(v) => patch.mutate({ preferred_provider: v })}
              options={[{ value: "yahoo", label: "Yahoo Finance" }, { value: "brapi", label: "Brapi (B3)" }]} />
          </SettingRow>
          <div className="pt-3.5 border-t border-[var(--border)]">
            <ApiKeyField field="brapi_key" label="Token da Brapi" configured={settings.has_brapi_key} />
            {!settings.has_brapi_key && <p className="mt-2 text-[12.5px] text-[var(--text-muted)]">É gratuito e deixa os preços da B3 mais estáveis. <Link href="/ajuda#brapi" className={LINK}>Como conseguir</Link></p>}
          </div>
        </>
      )}
    </Panel>
  );
}

const PROVIDERS = {
  gemini: { label: "Gemini", field: "gemini_api_key", has: "has_gemini_api_key" },
  claude: { label: "Claude", field: "claude_api_key", has: "has_claude_api_key" },
  openai: { label: "OpenAI", field: "openai_api_key", has: "has_openai_api_key" },
} as const;

export function AiSection() {
  const { data: settings } = useSettings();
  const patch = usePatchSettings();
  const [model, setModel] = useState("");
  useEffect(() => setModel(settings?.llm_model ?? ""), [settings?.llm_model]);
  const provider = settings && PROVIDERS[settings.preferred_llm];

  return (
    <Panel title="Inteligência artificial" data-tour="settings-ai">
      {!settings || !provider ? <Skeleton className="h-40 w-full" /> : (
        <>
          <p className="pb-3.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
            Opcional. Serve para comentar sua carteira e ler faturas em PDF, com uma chave sua. Os dados só vão para o provedor quando você pede.
          </p>
          <SettingRow label="Provedor">
            <Segmented ariaLabel="Provedor de inteligência artificial" value={settings.preferred_llm}
              // O modelo é de um provedor só: trocar um sem o outro quebraria a próxima análise.
              onChange={(v) => patch.mutate({ preferred_llm: v, llm_model: "" })}
              options={Object.entries(PROVIDERS).map(([value, p]) => ({ value: value as keyof typeof PROVIDERS, label: p.label }))} />
          </SettingRow>
          <div className="py-3.5 border-t border-[var(--border)]">
            <ApiKeyField key={provider.field} field={provider.field} label={`Chave do ${provider.label}`} configured={settings[provider.has]} />
            {settings.preferred_llm === "gemini" && !settings.has_gemini_api_key && (
              <p className="mt-2 text-[12.5px] text-[var(--text-muted)]">O Google oferece uma sem custo. <Link href="/ajuda#gemini" className={LINK}>Como conseguir</Link></p>
            )}
          </div>
          <div className="pt-3.5 border-t border-[var(--border)]">
            <Input label="Modelo" hint="Deixe vazio para usar o recomendado." autoComplete="off" spellCheck={false} value={model} onChange={(e) => setModel(e.target.value)}
              onBlur={() => { if (model.trim() !== (settings.llm_model ?? "")) patch.mutate({ llm_model: model.trim() }); }} />
          </div>
        </>
      )}
    </Panel>
  );
}
