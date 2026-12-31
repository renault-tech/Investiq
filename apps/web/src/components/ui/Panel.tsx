import { ReactNode } from "react";

interface PanelProps {
  title?: ReactNode;
  /** Ao lado do título: total, filtro, link. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  "data-tour"?: string;
}

/** Superfície padrão das telas: título discreto e conteúdo, sem enfeite. */
export function Panel({ title, aside, children, className = "", ...rest }: PanelProps) {
  return (
    <section
      {...rest}
      className={`min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)] p-5 ${className}`}
    >
      {(title || aside) && (
        <div className="flex items-center justify-between gap-3 mb-4 min-h-7">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</h2>
          {aside && <div className="text-[12.5px] text-[var(--text-secondary)]">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
