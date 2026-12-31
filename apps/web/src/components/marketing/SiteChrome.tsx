import { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/layout/Logo";

export function SiteHeader() {
  return (
    <header className="glass sticky top-0 z-30 border-b border-[var(--border)]">
      <div className="max-w-[1240px] mx-auto h-16 px-5 sm:px-8 flex items-center gap-2">
        <Link href="/" className="flex items-center gap-2.5 rounded-[10px]">
          <Logo />
          <span className="text-[17px] font-semibold tracking-[-.025em]">InvestIQ</span>
        </Link>
        <Link href="/login" className="ml-auto h-10 px-4 rounded-[10px] inline-flex items-center text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Entrar</Link>
        <Link href="/register" className="h-10 px-4 rounded-[10px] inline-flex items-center text-[14px] font-medium bg-[var(--accent)] text-[var(--on-accent)] hover:opacity-90 whitespace-nowrap">Criar conta</Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--border)]">
      <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-[13px] text-[var(--text-muted)]">
        <span className="mr-auto">O InvestIQ organiza suas contas e não recomenda investimentos.</span>
        <Link href="/termos" className="hover:text-[var(--text-primary)]">Termos de uso</Link>
        <Link href="/privacidade" className="hover:text-[var(--text-primary)]">Privacidade</Link>
      </div>
    </footer>
  );
}

/** Página de texto corrido: termos e privacidade. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="max-w-[680px] mx-auto px-5 sm:px-8 pt-14 pb-24 text-[15.5px] leading-[1.7] text-[var(--text-secondary)] [&_h2]:mt-10 [&_h2]:mb-2 [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:tracking-[-.015em] [&_h2]:text-[var(--text-primary)] [&_p]:mb-3 [&_ul]:mb-3 [&_ul]:pl-5 [&_ul]:list-disc [&_li]:mb-1.5 [&_strong]:text-[var(--text-primary)] [&_strong]:font-medium">
        <h1 className="text-[34px] leading-tight font-semibold tracking-[-.035em] text-[var(--text-primary)]">{title}</h1>
        <p className="mt-2 text-[13.5px] text-[var(--text-muted)]">Atualizado em {updated}</p>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
