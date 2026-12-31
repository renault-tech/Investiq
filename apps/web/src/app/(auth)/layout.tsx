import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/layout/Logo";
import { ProductShot } from "@/components/marketing/ProductShot";

export const metadata: Metadata = { robots: { index: false } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh grid lg:grid-cols-[minmax(460px,5fr)_7fr]">
      <div className="flex flex-col px-6 sm:px-12 py-7">
        <Link href="/" className="inline-flex items-center gap-2.5 self-start rounded-[10px]">
          <Logo />
          <span className="text-[17px] font-semibold tracking-[-.025em]">InvestIQ</span>
        </Link>
        <main className="flex-1 flex flex-col justify-center w-full max-w-[380px] mx-auto py-10">{children}</main>
        <p className="flex gap-4 text-[12.5px] text-[var(--text-muted)]">
          <Link href="/termos" className="hover:text-[var(--text-primary)]">Termos de uso</Link>
          <Link href="/privacidade" className="hover:text-[var(--text-primary)]">Privacidade</Link>
        </p>
      </div>
      {/* A imagem sai pela borda: é uma janela para o app, não uma ilustração. */}
      <aside aria-hidden className="hidden lg:block relative overflow-hidden border-l border-[var(--border)] bg-[var(--surface-2)]">
        <div className="absolute left-14 top-1/2 -translate-y-1/2 w-[1240px]">
          <ProductShot name="visao-geral" alt="" width={1600} height={1000} />
        </div>
      </aside>
    </div>
  );
}
