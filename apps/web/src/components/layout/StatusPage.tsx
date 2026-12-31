import { ReactNode } from "react";
import { Logo } from "./Logo";

/** Página inteira de aviso: sem conexão, não encontrada, erro. */
export function StatusPage({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) {
  return (
    <main className="min-h-dvh flex flex-col justify-center max-w-[440px] mx-auto px-6 py-16">
      <Logo size={38} />
      <h1 className="mt-7 text-[28px] leading-tight font-semibold tracking-[-.03em]">{title}</h1>
      <p className="mt-2.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">{children}</p>
      <div className="mt-7 flex flex-wrap gap-3">{action}</div>
    </main>
  );
}

export const STATUS_LINK = "h-10 px-4 rounded-[10px] inline-flex items-center text-[13.5px] font-medium bg-[var(--accent)] text-[var(--on-accent)] hover:opacity-90";
