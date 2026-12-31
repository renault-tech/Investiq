"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, X } from "lucide-react";
import { useOnboardingStatus } from "@/hooks/useOnboarding";
import type { OnboardingStatus } from "@/lib/onboarding-api";

const DISMISS_KEY = "investiq_onboarding_dismissed";

// Na ordem em que um passo ajuda o seguinte: sem conta, o lançamento não mexe
// em saldo nenhum; sem carteira, não há onde pôr o ativo.
const STEPS: { key: keyof OnboardingStatus; label: string; href: string }[] = [
  { key: "has_account", label: "Cadastrar uma conta", href: "/finances/contas" },
  { key: "has_finance_transaction", label: "Importar o extrato ou lançar um gasto", href: "/finances/importar" },
  { key: "has_card", label: "Cadastrar um cartão", href: "/finances/cards" },
  { key: "has_portfolio", label: "Criar uma carteira", href: "/investments" },
  { key: "has_position", label: "Adicionar um ativo", href: "/investments" },
  { key: "has_goal", label: "Criar uma meta", href: "/goals" },
];

export function OnboardingChecklist() {
  const { data: status } = useOnboardingStatus();
  const [dismissed, setDismissed] = useState(true); // só aparece depois de ler o navegador, sem piscar

  useEffect(() => {
    setDismissed(localStorage.getItem(DISMISS_KEY) === "true");
  }, []);

  if (!status || dismissed) return null;
  const done = STEPS.filter((s) => status[s.key]).length;
  if (done === STEPS.length) return null;
  const next = STEPS.find((s) => !status[s.key])!;

  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)] p-5">
      <div className="flex items-center gap-3">
        <h2 className="text-[14px] font-semibold">Primeiros passos</h2>
        <span className="text-[12.5px] text-[var(--text-secondary)] tabular-nums">{done} de {STEPS.length}</span>
        <button
          onClick={() => { localStorage.setItem(DISMISS_KEY, "true"); setDismissed(true); }}
          aria-label="Esconder primeiros passos"
          className="ml-auto -mr-2 w-9 h-9 rounded-[9px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
        >
          <X size={17} />
        </button>
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {STEPS.map((step, i) => (
          <li key={step.key}>
            {status[step.key] ? (
              <span className="flex items-center gap-2.5 h-full min-h-12 px-3 py-2 text-[13px] leading-snug text-[var(--text-muted)] line-through">
                <Check size={16} className="text-[var(--accent)] flex-shrink-0" aria-hidden /> {step.label}
              </span>
            ) : (
              <Link
                href={step.href}
                className={`flex items-center gap-2.5 h-full min-h-12 px-3 py-2 rounded-[11px] border text-[13px] leading-snug transition-colors ${
                  step === next ? "border-[var(--accent)] bg-[var(--glow)] font-medium" : "border-[var(--border)] hover:border-[var(--border-strong)]"}`}
              >
                <span className="tabular-nums text-[var(--text-muted)] w-4 text-center flex-shrink-0">{i + 1}</span>
                <span className="flex-1">{step.label}</span>
                {step === next && <ArrowRight size={15} aria-hidden className="flex-shrink-0" />}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
