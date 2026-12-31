"use client";

import { Check } from "lucide-react";
import { usePatchSettings, useSettings } from "@/hooks/useSettings";
import type { AllocationSlice } from "@/lib/portfolio-api";

const PROFILES = [
  { value: "conservador", label: "Conservador", risk: 20, text: "Quero estabilidade, mesmo rendendo menos." },
  { value: "moderado", label: "Moderado", risk: 50, text: "Aceito alguma oscilação para crescer." },
  { value: "arrojado", label: "Arrojado", risk: 80, text: "Aguento quedas grandes pensando no longo prazo." },
] as const;
const SAFE = new Set(["cash", "fixed_income_br"]);

/** Perfil declarado ao lado da carteira real. Os percentuais por perfil são uma
 *  referência didática, e o card diz isso. */
export function RiskProfileCard({ allocation }: { allocation: AllocationSlice[] }) {
  const { data: settings } = useSettings();
  const patch = usePatchSettings();
  const selected = PROFILES.find((p) => p.value === settings?.risk_profile);
  const total = allocation.reduce((s, a) => s + a.value, 0);
  const real = total > 0 ? (allocation.filter((a) => !SAFE.has(a.asset_type)).reduce((s, a) => s + a.value, 0) / total) * 100 : null;
  const gap = selected && real !== null ? real - selected.risk : null;

  return (
    <div className="h-full flex flex-col">
      <h2 className="text-[14px] font-semibold">Seu perfil</h2>
      <div className="flex flex-col gap-2 mt-4" role="radiogroup" aria-label="Perfil de risco">
        {PROFILES.map((p) => {
          const active = selected?.value === p.value;
          return (
            <button key={p.value} type="button" role="radio" aria-checked={active} disabled={patch.isPending} onClick={() => patch.mutate({ risk_profile: p.value })}
              className={`flex items-center gap-3 px-4 py-3 rounded-[12px] border text-left transition-colors ${active ? "border-[var(--accent)] bg-[var(--glow)]" : "border-[var(--border)] hover:border-[var(--border-strong)]"}`}>
              <span className="flex-1"><span className="block text-[13.5px] font-medium">{p.label}</span><span className="block text-[12.5px] text-[var(--text-secondary)] mt-0.5">{p.text}</span></span>
              {active && <Check size={17} className="text-[var(--accent)]" aria-hidden />}
            </button>
          );
        })}
      </div>
      {real !== null && (
        <div className="mt-6">
          <div className="flex items-baseline justify-between text-[13px]"><span className="text-[var(--text-secondary)]">Em renda variável</span><span className="font-semibold tabular-nums">{Math.round(real)}%</span></div>
          <div className="relative h-2 rounded-full bg-[var(--surface-3)] mt-2">
            <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]" style={{ width: `${real}%` }} />
            {selected && <span className="absolute -top-1 h-4 w-0.5 rounded bg-[var(--text-primary)]" style={{ left: `${selected.risk}%` }} />}
          </div>
          <p className="text-[13px] mt-3">{gap === null ? "Escolha um perfil para comparar com a sua carteira." : Math.abs(gap) <= 10 ? "Sua carteira combina com o perfil." : gap > 0 ? "Sua carteira arrisca mais do que o perfil sugere." : "Sua carteira arrisca menos do que o perfil permite."}</p>
        </div>
      )}
      <p className="mt-auto pt-4 text-[12.5px] text-[var(--text-muted)]">{selected ? `Referência para ${selected.label.toLowerCase()}: cerca de ${selected.risk}%. ` : ""}Serve de estudo, não é recomendação.</p>
    </div>
  );
}
