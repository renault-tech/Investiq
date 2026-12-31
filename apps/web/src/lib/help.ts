import type { HelpArticle, Tutorial } from "./tutorials";

export interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  group: string;
  /** Passo a passo (numerado) ou explicação da tela (título e texto). */
  ordered: boolean;
  steps: { title?: string; body: string }[];
  note?: string;
  href?: string;
}

export function helpTopics(articles: HelpArticle[], tutorials: Tutorial[]): HelpTopic[] {
  return [
    ...articles.map((a): HelpTopic => ({
      id: a.id, title: a.title, summary: a.summary, group: "Como fazer", ordered: true, note: a.note, steps: a.steps.map((body) => ({ body })),
    })),
    ...tutorials.map((t): HelpTopic => ({
      id: `tela${t.route.replace(/[^a-z]+/g, "-").replace(/-$/, "")}`, title: t.label, summary: t.summary, group: "As telas", ordered: false, steps: t.steps,
      href: t.route.includes("[") || t.route === "/ajuda" ? undefined : t.route,
    })),
  ];
}

const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Todas as palavras precisam aparecer; quem as tem no título vem primeiro. */
export function searchHelp(topics: HelpTopic[], query: string): HelpTopic[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return topics;
  const has = (text: string) => words.every((w) => normalize(text).includes(w));
  const matches = topics.filter((t) => has([t.title, t.summary, t.note ?? "", ...t.steps.flatMap((s) => [s.title ?? "", s.body])].join(" ")));
  return matches.sort((a, b) => Number(has(b.title)) - Number(has(a.title)));
}
