import { ReactNode } from "react";

export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-7">
      <h1 className="text-[26px] font-semibold tracking-[-.03em] leading-tight">{title}</h1>
      {children && <p className="mt-2 text-[14.5px] text-[var(--text-secondary)]">{children}</p>}
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-[10px] px-3.5 py-2.5 text-[13.5px] text-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_11%,transparent)]">
      {children}
    </p>
  );
}

export const AUTH_LINK = "text-[var(--accent)] font-medium underline-offset-4 hover:underline";
