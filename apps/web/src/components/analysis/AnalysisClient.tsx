"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeOff, FileText, KeyRound, LineChart } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Panel } from "@/components/ui/Panel";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { getRecentContext, saveAnalysis } from "@/lib/analysis-api";
import { formatDay } from "@/lib/dates";
import { getPortfolioSummary, listPortfolios } from "@/lib/portfolio-api";
import { firstSentence, portfolioBrief } from "@/lib/portfolio-brief";
import { streamAnalysis } from "@/lib/sse";
import { useAnalyses, useAnalysis } from "@/hooks/useAnalyses";
import { useSettings } from "@/hooks/useSettings";
import { useUIStore } from "@/store/useUIStore";
import { AnalysisChat } from "./AnalysisChat";

const Prose = dynamic(() => import("./Prose"), { ssr: false, loading: () => <TextSkeleton /> });

const LINK_BUTTON = "h-10 px-4 rounded-[10px] inline-flex items-center text-[13.5px] font-medium bg-[var(--accent)] text-[var(--on-accent)] hover:opacity-90";

export function AnalysisClient() {
  const queryClient = useQueryClient();
  const privacy = useUIStore((s) => s.privacy);
  const togglePrivacy = useUIStore((s) => s.togglePrivacy);
  const { data: settings } = useSettings();
  const portfolios = useQuery({ queryKey: ["portfolios"], queryFn: listPortfolios });

  const [chosenPortfolio, setChosenPortfolio] = useState<string | null>(null);
  const [chosenAnalysis, setChosenAnalysis] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const portfolioId = chosenPortfolio ?? portfolios.data?.[0]?.id ?? null;
  const analyses = useAnalyses(portfolioId);
  // Sem escolha, abre a mais recente: é a que a pessoa veio ler.
  const analysisId = chosenAnalysis ?? analyses.data?.[0]?.id ?? null;
  const analysis = useAnalysis(analysisId);
  const hasKey = settings?.[`has_${settings.preferred_llm}_api_key`] ?? true;
  const writing = draft !== null;

  async function write() {
    if (!portfolioId) return;
    const controller = new AbortController();
    abort.current = controller;
    setDraft("");
    try {
      const [summary, recent] = await Promise.all([
        getPortfolioSummary(portfolioId),
        getRecentContext(portfolioId).catch(() => ({ raw_texts: [] })),
      ]);
      if (summary.positions.length === 0) throw new Error("Esta carteira ainda não tem ativos.");
      const result = await streamAnalysis(
        { portfolio_id: portfolioId, previous_analyses: recent.raw_texts, messages: [{ role: "user", content: portfolioBrief(summary) }] },
        setDraft, controller.signal,
      );
      const saved = await saveAnalysis({
        portfolio_id: portfolioId, raw_text: result.text, sections: { summary: firstSentence(result.text) }, provider: result.provider, model: result.model,
      });
      await queryClient.invalidateQueries({ queryKey: ["analyses", portfolioId] });
      setChosenAnalysis(saved.id);
    } catch (err) {
      if (!controller.signal.aborted) toast.error(err instanceof Error ? err.message : "Não foi possível escrever a análise. Tente de novo.");
    }
    setDraft(null);
  }

  if (portfolios.isError) return <div className="p-7"><ErrorState title="Não foi possível carregar as carteiras" onRetry={portfolios.refetch} /></div>;
  if (portfolios.data?.length === 0) {
    return (
      <EmptyState icon={LineChart} title="Você ainda não tem uma carteira" description="A análise comenta os ativos que você registrou."
        action={<Link href="/investments" className={LINK_BUTTON}>Ir para Investimentos</Link>} />
    );
  }

  const text = writing ? draft : analysis.data?.raw_text;
  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {(portfolios.data?.length ?? 0) > 1 && (
          <Select ariaLabel="Carteira" className="w-60" value={portfolioId ?? ""} disabled={writing}
            onChange={(id) => { setChosenPortfolio(id); setChosenAnalysis(null); }}
            options={portfolios.data!.map((p) => ({ value: p.id, label: p.name }))} />
        )}
        <div className="ml-auto">
          {writing
            ? <Button variant="secondary" onClick={() => abort.current?.abort()}>Parar</Button>
            : hasKey && <Button onClick={write} disabled={!portfolioId}>{analyses.data?.length ? "Escrever outra" : "Escrever análise"}</Button>}
        </div>
      </div>

      <div className="grid gap-4 items-start lg:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <Panel className="!p-6 sm:!p-9 min-h-[320px]">
          {privacy && text ? (
            <EmptyState icon={EyeOff} title="Os valores estão escondidos" description="O texto cita quanto você tem em cada ativo." action={<Button variant="secondary" onClick={togglePrivacy}>Mostrar valores</Button>} />
          ) : text ? (
            <>
              {!writing && analysis.data && (
                <p className="mb-6 text-[13px] text-[var(--text-muted)]">Escrita em {formatDay(analysis.data.created_at.slice(0, 10))} por {analysis.data.model ?? "um modelo de IA"}. Pode conter erros e não é recomendação de investimento.</p>
              )}
              <div aria-live={writing ? "polite" : undefined} className="max-w-[72ch]"><Prose>{text}</Prose></div>
            </>
          ) : writing || analyses.isLoading || (analysisId && analysis.isLoading) ? (
            <TextSkeleton />
          ) : analysis.isError ? (
            <ErrorState title="Não foi possível abrir a análise" onRetry={analysis.refetch} />
          ) : !hasKey ? (
            <EmptyState icon={KeyRound} title="Falta uma chave de IA" description="A análise usa uma chave sua. O Google oferece uma sem custo."
              action={<div className="flex flex-wrap justify-center gap-2"><Link href="/settings" className={LINK_BUTTON}>Cadastrar chave</Link><Link href="/ajuda#gemini" className="h-10 px-4 inline-flex items-center text-[13.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Como conseguir</Link></div>} />
          ) : (
            <EmptyState icon={FileText} title="Nenhuma análise desta carteira" description="Um texto curto sobre composição, concentração e riscos. Leva cerca de um minuto." />
          )}
        </Panel>

        <div className="flex flex-col gap-4 lg:sticky lg:top-20">
          {!writing && !privacy && hasKey && analysis.data && <AnalysisChat key={analysis.data.id} analysis={analysis.data} />}
          {(analyses.data?.length ?? 0) > 1 && (
            <Panel title="Anteriores">
              <ul className="-mx-2 max-h-[320px] overflow-y-auto [scrollbar-width:thin]">
                {analyses.data!.map((a) => (
                  <li key={a.id}>
                    <button onClick={() => setChosenAnalysis(a.id)} disabled={writing} aria-current={a.id === analysisId ? "true" : undefined}
                      className={`w-full px-3 py-2 rounded-[10px] text-left transition-colors hover:bg-[var(--surface-2)] ${a.id === analysisId ? "bg-[var(--surface-3)]" : ""}`}>
                      <span className="block text-[13.5px]">{formatDay(a.created_at.slice(0, 10))}</span>
                      {!privacy && <span className="block text-[12.5px] text-[var(--text-muted)] truncate">{a.summary_snippet}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function TextSkeleton() {
  return <div className="max-w-[72ch] flex flex-col gap-3" aria-label="Carregando">{["w-40 h-5", "w-full", "w-11/12", "w-4/5", "w-48 h-5 mt-5", "w-full", "w-10/12"].map((w, i) => <Skeleton key={i} className={`h-3.5 ${w}`} />)}</div>;
}
