"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Texto escrito pelo modelo, com a tipografia do app. Imagens e links saem:
 *  o texto não é nosso, e um link nele não deve parecer que é. */
export default function Prose({ children, className = "" }: { children: string; className?: string }) {
  return (
    <div className={`text-[15px] leading-[1.7] break-words [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h2]:tracking-[-.015em] [&_h2:first-child]:mt-0 [&_h3]:mt-5 [&_h3]:mb-1.5 [&_h3]:font-semibold [&_p]:mb-3 [&_p:last-child]:mb-0 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mb-1.5 [&_li]:marker:text-[var(--text-muted)] [&_table]:mb-3 [&_table]:w-full [&_table]:text-[13.5px] [&_th]:text-left [&_th]:font-medium [&_th]:text-[var(--text-secondary)] [&_td]:py-1.5 [&_td]:pr-4 [&_th]:pr-4 [&_td:last-child]:pr-0 [&_th:last-child]:pr-0 [&_tr]:border-b [&_tr]:border-[var(--border)] [&_strong]:font-semibold ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={["img", "a"]} unwrapDisallowed>{children}</ReactMarkdown>
    </div>
  );
}
