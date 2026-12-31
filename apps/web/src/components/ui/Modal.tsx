"use client";

import { ReactNode } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  description?: string;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl";
}

const MAX_WIDTH_CLASSES = { sm: "sm:max-w-sm", md: "sm:max-w-md", lg: "sm:max-w-lg", xl: "sm:max-w-2xl", "2xl": "sm:max-w-4xl" };

const OVERLAY = "fixed inset-0 z-50 bg-black/45 backdrop-blur-[3px] animate-fade";
const CLOSE = "w-9 h-9 -mr-2 rounded-[9px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors";

/** Diálogo central (folha que sobe de baixo, no celular). O foco fica preso
 *  dentro e volta para quem abriu; Esc e clique fora fecham. */
export function Modal({ title, description, onClose, children, footer, maxWidth = "md" }: ModalProps) {
  return (
    <Dialog.Root open onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={OVERLAY} />
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 pointer-events-none">
          <Dialog.Content
            {...(description ? {} : { "aria-describedby": undefined })}
            className={`pointer-events-auto glass-pop animate-sheet sm:animate-pop w-full ${MAX_WIDTH_CLASSES[maxWidth]} max-h-[92dvh] flex flex-col rounded-t-[20px] sm:rounded-[18px] outline-none`}
          >
            <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3">
              <div className="min-w-0">
                <Dialog.Title className="text-[16px] font-semibold text-[var(--text-primary)] leading-9">{title}</Dialog.Title>
                {description && <Dialog.Description className="text-[13px] text-[var(--text-secondary)]">{description}</Dialog.Description>}
              </div>
              <Dialog.Close className={CLOSE} aria-label="Fechar"><X size={18} /></Dialog.Close>
            </div>
            <div className="px-5 pb-5 overflow-y-auto overscroll-contain">{children}</div>
            {footer && <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[var(--border)] pb-safe">{footer}</div>}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Painel lateral: formulários e detalhes que se beneficiam de continuar vendo
 *  a tela por trás. No celular vira uma folha de altura quase cheia. */
export function Sheet({ title, description, onClose, children, footer, width = 440 }: Omit<ModalProps, "maxWidth"> & { width?: number }) {
  return (
    <Dialog.Root open onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={OVERLAY} />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          style={{ "--sheet-w": `${width}px` } as React.CSSProperties}
          className="glass-pop animate-sheet fixed z-50 inset-x-0 bottom-0 max-h-[94dvh] rounded-t-[20px] sm:inset-y-3 sm:right-3 sm:left-auto sm:max-h-none sm:w-[var(--sheet-w)] sm:rounded-[18px] flex flex-col outline-none"
        >
          <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-2">
            <div className="min-w-0">
              <Dialog.Title className="text-[16px] font-semibold text-[var(--text-primary)] leading-9 truncate">{title}</Dialog.Title>
              {description && <Dialog.Description className="text-[13px] text-[var(--text-secondary)]">{description}</Dialog.Description>}
            </div>
            <Dialog.Close className={CLOSE} aria-label="Fechar"><X size={18} /></Dialog.Close>
          </div>
          <div className="flex-1 min-h-0 px-5 pb-5 overflow-y-auto overscroll-contain">{children}</div>
          {footer && <div className="px-5 py-3.5 border-t border-[var(--border)] pb-safe">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
