import { ReactNode } from "react";

/** Nome à esquerda, controle à direita; empilha quando não cabe. */
export function SettingRow({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 py-3.5 border-t border-[var(--border)] first:border-t-0 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-52">
        <p className="text-[14px]">{label}</p>
        {hint && <p className="mt-0.5 text-[12.5px] leading-relaxed text-[var(--text-muted)]">{hint}</p>}
      </div>
      {children && <div className="flex-shrink-0 max-w-full">{children}</div>}
    </div>
  );
}
