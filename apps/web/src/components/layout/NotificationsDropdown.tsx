"use client";

import { useState } from "react";
import { Popover } from "radix-ui";
import { TOPBAR_BUTTON } from "./topbar-button";
import { Bell, Check, TrendingUp, Wallet, CircleDollarSign, Info } from "lucide-react";
import { useNotifications, useMarkNotificationRead, useMarkAllNotificationsRead } from "@/hooks/useNotifications";
import { Notification } from "@/lib/notifications-api";

const ICONS: Record<Notification["type"], typeof Bell> = {
  price_alert: TrendingUp,
  budget_exceeded: Wallet,
  // Não se produz mais notificação bill_due (conta vencendo é assunto da
  // Central de Ações), mas as já gravadas continuam no banco e precisam de
  // ícone — sem esta chave, ICONS[notif.type] vira undefined e a lista quebra.
  bill_due: CircleDollarSign,
  system: Info,
};

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `${minutes}min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export function NotificationsDropdown() {
  const [open, setOpen] = useState(false);
  const { data, isError } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const unreadCount = data?.unread_count ?? 0;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          className={`relative ${TOPBAR_BUTTON} ${open ? "bg-[var(--surface-2)] text-[var(--text-primary)]" : ""}`}
          aria-label={`Notificações${unreadCount > 0 ? ` (${unreadCount} não lidas)` : ""}`}
          title="Notificações"
        >
          <Bell size={17} />
          {unreadCount > 0 && <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--danger)]" />}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={10}
          className="glass-pop animate-pop z-[80] w-[360px] max-w-[calc(100vw-20px)] max-h-[min(480px,var(--radix-popover-content-available-height))] rounded-[16px] flex flex-col outline-none"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">Notificações</h3>
            {unreadCount > 0 && (
              <button
                onClick={() => markAllRead.mutate()}
                className="flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
              >
                <Check size={12} /> Marcar todas como lidas
              </button>
            )}
          </div>

          <div className="overflow-y-auto flex-1">
            {isError ? (
              <p className="p-6 text-center text-sm text-[var(--text-muted)]">
                Não foi possível carregar as notificações.
              </p>
            ) : !data || data.items.length === 0 ? (
              <p className="p-6 text-center text-sm text-[var(--text-muted)]">
                Nenhuma notificação por aqui.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {data.items.map((notif) => {
                  const Icon = ICONS[notif.type];
                  const unread = !notif.read_at;
                  return (
                    <li key={notif.id}>
                      <button
                        onClick={() => unread && markRead.mutate(notif.id)}
                        className={`w-full text-left flex gap-3 px-4 py-3 hover:bg-[var(--surface-2)] ${
                          unread ? "bg-[var(--surface-2)]" : ""
                        }`}
                      >
                        <Icon size={15} className="mt-0.5 shrink-0 text-[var(--text-muted)]" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                            {notif.title}
                          </p>
                          {notif.body && (
                            <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5 line-clamp-2">{notif.body}</p>
                          )}
                          <p className="text-[12px] text-[var(--text-muted)] mt-1">{timeAgo(notif.created_at)}</p>
                        </div>
                        {unread && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0 mt-1.5" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
