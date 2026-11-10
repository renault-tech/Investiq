"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useAnalytics } from "@/hooks/useAnalytics";
import { useActionCenter } from "@/hooks/useActions";
import { useMask } from "@/hooks/useMask";
import { buildInsights, type InsightTone } from "@/lib/insights";

const TONE_COLOR: Record<InsightTone, string> = {
  warning: "var(--warning)",
  positive: "var(--accent)",
  neutral: "var(--accent-2)",
};
const ROTATE_MS = 9000;

/** Caixa "IQ Insight" da barra lateral. Era um texto fixo; agora alterna entre
 * leituras reais das finanças (conta vencida, categoria fora do normal, taxa
 * de poupança, fôlego), cada uma com link para a tela onde dá para agir. Sem
 * dado suficiente, mostra a orientação inicial em vez de inventar. */
export function IqInsight() {
  const { data: analytics } = useAnalytics(6);
  const { data: actions } = useActionCenter();
  const mask = useMask();
  const insights = buildInsights(analytics, actions);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (insights.length < 2 || paused) return;
    // Quem pediu menos movimento não recebe troca automática — só os pontos.
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setIndex((i) => i + 1), ROTATE_MS);
    return () => window.clearInterval(id);
  }, [insights.length, paused]);

  const current = insights.length > 0 ? insights[index % insights.length] : null;
  const color = current ? TONE_COLOR[current.tone] : "var(--accent-2)";

  return (
    <div
      className="rounded-[14px] p-[13px] mb-3"
      style={{
        border: `1px solid color-mix(in srgb,${color} 22%,transparent)`,
        background: `linear-gradient(165deg,color-mix(in srgb,${color} 14%,transparent),color-mix(in srgb,${color} 3%,transparent))`,
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="flex items-center gap-[7px] mb-2">
        <span className="w-1.5 h-1.5 rounded-full animate-pulse-dot" style={{ background: color }} />
        <span className="text-[10.5px] tracking-[.12em] uppercase font-semibold flex-1" style={{ color }}>
          IQ Insight
        </span>
        {insights.length > 1 && (
          <span className="flex items-center gap-1" role="tablist" aria-label="Insights">
            {insights.map((insight, i) => (
              <button
                key={insight.key}
                role="tab"
                aria-selected={i === index % insights.length}
                aria-label={`Insight ${i + 1} de ${insights.length}`}
                onClick={() => setIndex(i)}
                className="w-1.5 h-1.5 rounded-full transition-opacity"
                style={{ background: color, opacity: i === index % insights.length ? 1 : 0.3 }}
              />
            ))}
          </span>
        )}
      </div>
      {current ? (
        <Link href={current.href} className="block group" aria-live="polite">
          <span className="block text-[12.5px] leading-[1.5] text-[var(--text-secondary)]">
            {current.parts.map((p, i) => (
              <span key={i} className={p.money ? "text-[var(--text-primary)] font-medium tabular-nums" : undefined}>
                {p.money ? mask(p.text) : p.text}
              </span>
            ))}
          </span>
          <span className="flex items-center gap-1 text-[11px] font-medium mt-1.5 group-hover:gap-1.5 transition-[gap]" style={{ color }}>
            Ver detalhes <ArrowRight size={11} />
          </span>
        </Link>
      ) : (
        <div className="text-[12.5px] leading-[1.5] text-[var(--text-secondary)]">
          Lance suas receitas e despesas em Finanças: com alguns meses de histórico, as leituras do seu dinheiro aparecem aqui.
        </div>
      )}
    </div>
  );
}
