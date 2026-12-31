"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, PlayCircle, SearchX } from "lucide-react";
import { useTour } from "@/components/tour/TourProvider";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchField } from "@/components/ui/SearchField";
import { HELP_ARTICLES, TUTORIALS } from "@/lib/tutorials";
import { helpTopics, searchHelp, type HelpTopic } from "@/lib/help";

const TOPICS = helpTopics(HELP_ARTICLES, TUTORIALS);

/** Lista à esquerda, texto à direita; no celular, um de cada vez. O assunto
 *  aberto fica no endereço (#cartao), para dar para mandar o link. */
export function HelpClient() {
  const { startTour } = useTour();
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    const read = () => setOpenId(decodeURIComponent(window.location.hash.slice(1)) || null);
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const found = useMemo(() => searchHelp(TOPICS, query), [query]);
  const open = TOPICS.find((t) => t.id === openId) ?? null;
  const shown = open ?? TOPICS[0];
  const groups = [...new Set(found.map((t) => t.group))];

  return (
    <div className="p-4 md:px-7 md:py-6 pb-24 md:pb-14 grid gap-x-10 gap-y-4 lg:grid-cols-[320px_minmax(0,1fr)] items-start">
      <nav aria-label="Assuntos da ajuda" className={`${open ? "hidden lg:block" : ""} lg:sticky lg:top-20`}>
        <SearchField value={query} onChange={setQuery} placeholder="Buscar na ajuda" ariaLabel="Buscar na ajuda" />
        <div className="mt-4 lg:max-h-[calc(100dvh-220px)] lg:overflow-y-auto [scrollbar-width:thin]">
          {found.length === 0 && <EmptyState size="sm" icon={SearchX} title={`Nada sobre “${query}”`} description="Tente outra palavra, como fatura ou senha." />}
          {groups.map((group) => (
            <div key={group} className="mb-5">
              <h2 className="px-3 pb-1.5 text-[12.5px] text-[var(--text-muted)]">{group}</h2>
              <ul>
                {found.filter((t) => t.group === group).map((t) => (
                  <li key={t.id}>
                    <a
                      href={`#${t.id}`}
                      aria-current={shown.id === t.id ? "true" : undefined}
                      className={`flex items-center min-h-10 px-3 py-1.5 rounded-[10px] text-[14px] leading-snug transition-colors ${
                        shown.id === t.id ? "lg:bg-[var(--surface-3)] lg:text-[var(--text-primary)] lg:font-medium" : ""} text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]`}
                    >
                      {t.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <Button variant="secondary" onClick={startTour} className="w-full"><PlayCircle size={16} /> Refazer o tour</Button>
      </nav>

      <div className={open ? "" : "hidden lg:block"}>
        <a href="#" className="lg:hidden inline-flex items-center gap-1.5 h-10 text-[13.5px] text-[var(--text-secondary)]"><ArrowLeft size={16} /> Todos os assuntos</a>
        <Topic topic={shown} />
      </div>
    </div>
  );
}

function Topic({ topic }: { topic: HelpTopic }) {
  return (
    <article className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)] p-6 sm:p-9">
      <h1 className="text-[24px] leading-tight font-semibold tracking-[-.025em]">{topic.title}</h1>
      <p className="mt-2 text-[15px] text-[var(--text-secondary)]">{topic.summary}</p>
      {topic.ordered ? (
        <ol className="mt-7 max-w-[68ch] flex flex-col gap-4">
          {topic.steps.map((step, i) => (
            <li key={i} className="flex gap-4 text-[15px] leading-relaxed">
              <span aria-hidden className="w-6 flex-shrink-0 text-right font-semibold tabular-nums text-[var(--accent)]">{i + 1}</span>
              <span>{step.body}</span>
            </li>
          ))}
        </ol>
      ) : (
        <dl className="mt-7 max-w-[68ch] flex flex-col gap-5">
          {topic.steps.map((step) => (
            <div key={step.title}>
              <dt className="text-[15px] font-medium">{step.title}</dt>
              <dd className="mt-1 text-[15px] leading-relaxed text-[var(--text-secondary)]">{step.body}</dd>
            </div>
          ))}
        </dl>
      )}
      {topic.note && <p className="mt-7 max-w-[68ch] rounded-[12px] bg-[var(--surface-2)] px-4 py-3 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{topic.note}</p>}
      {topic.href && (
        <Link href={topic.href} className="mt-8 inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--accent)]">Abrir {topic.title} <ArrowRight size={16} /></Link>
      )}
    </article>
  );
}
