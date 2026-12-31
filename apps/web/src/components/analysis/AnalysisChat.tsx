"use client";

import dynamic from "next/dynamic";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/ui/Panel";
import { addMessage, AnalysisDetail } from "@/lib/analysis-api";
import { streamAnalysis } from "@/lib/sse";

const Prose = dynamic(() => import("./Prose"), { ssr: false });

const STARTERS = ["O que mais pesa no risco?", "Quanto está fora do Brasil?", "O que mudou desde a última?"];

const SYSTEM = `Você responde perguntas sobre a análise de carteira abaixo. Escreva em português do Brasil, em poucas frases e linguagem comum. Use só os dados que estão nela. Não diga para comprar, vender, manter ou trocar nenhum ativo.\n\nAnálise:\n`;

/** Perguntas sobre a análise aberta. */
export function AnalysisChat({ analysis }: { analysis: AnalysisDetail }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [pending, setPending] = useState<{ question: string; answer: string } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const messages = [
    ...analysis.messages,
    ...(pending ? [{ id: "pergunta", role: "user" as const, content: pending.question }, { id: "resposta", role: "assistant" as const, content: pending.answer }] : []),
  ];

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [analysis.messages.length, pending]);

  async function ask(question: string) {
    if (!question || pending) return;
    setText("");
    setPending({ question, answer: "" });
    try {
      const history = analysis.messages.map(({ role, content }) => ({ role, content }));
      const { text: answer } = await streamAnalysis(
        { messages: [...history, { role: "user", content: question }], system: SYSTEM + analysis.raw_text },
        (full) => setPending({ question, answer: full }),
      );
      // Só guarda a troca completa: uma pergunta sem resposta quebraria a próxima.
      await addMessage(analysis.id, question, "user");
      await addMessage(analysis.id, answer, "assistant");
      await queryClient.invalidateQueries({ queryKey: ["analysis", analysis.id] });
    } catch (err) {
      setText(question);
      toast.error(err instanceof Error ? err.message : "Não foi possível responder. Tente de novo.");
    }
    setPending(null);
  }

  return (
    <Panel title="Pergunte sobre a carteira">
      {messages.length > 0 ? (
        <div ref={listRef} role="log" className="max-h-[420px] overflow-y-auto [scrollbar-width:thin] flex flex-col gap-3 -mr-2 pr-2">
          {messages.map((m) => m.role === "user" ? (
            <p key={m.id} className="self-end max-w-[88%] rounded-[14px] rounded-br-[5px] bg-[var(--surface-3)] px-3.5 py-2 text-[14px] leading-relaxed">{m.content}</p>
          ) : m.content ? (
            <Prose key={m.id} className="!text-[14px]">{m.content}</Prose>
          ) : (
            <p key={m.id} className="text-[13.5px] text-[var(--text-muted)]">Escrevendo…</p>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {STARTERS.map((q) => (
            <button key={q} type="button" onClick={() => ask(q)} className="min-h-9 px-3 rounded-[10px] border border-[var(--border)] text-left text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]">{q}</button>
          ))}
        </div>
      )}
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); ask(text.trim()); }} className="relative mt-4">
        <input value={text} onChange={(e) => setText(e.target.value)} disabled={!!pending} maxLength={2000} aria-label="Sua pergunta" placeholder="Escreva sua pergunta" className="field pr-12" />
        <button type="submit" disabled={!text.trim() || !!pending} aria-label="Enviar pergunta" className="absolute right-1 inset-y-1 w-9 rounded-[8px] flex items-center justify-center bg-[var(--accent)] text-[var(--on-accent)] disabled:bg-transparent disabled:text-[var(--text-muted)]"><ArrowUp size={17} /></button>
      </form>
    </Panel>
  );
}
