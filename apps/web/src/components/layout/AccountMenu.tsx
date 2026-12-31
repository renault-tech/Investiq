"use client";

import { ReactNode, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen, ChartNoAxesColumn, LogOut, MessageSquare, Moon, Settings, Sun } from "lucide-react";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/Menu";
import { FeedbackDialog } from "@/components/feedback/FeedbackDialog";
import { useUserStore } from "@/store/useUserStore";
import { useUIStore } from "@/store/useUIStore";
import { logout } from "@/lib/api-client";

export function useThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = !mounted || resolvedTheme !== "light";
  return { mounted, dark, toggle: () => setTheme(dark ? "light" : "dark") };
}

export function useLogout() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setUser = useUserStore((s) => s.setUser);
  return async () => {
    await logout();
    setUser(null);
    // router.push é navegação client-side: o QueryClient da raiz sobrevive à
    // troca de tela. Sem limpar, quem entrasse em seguida na mesma aba leria do
    // cache os dados do usuário anterior.
    queryClient.clear();
    router.push("/login");
  };
}

export function Avatar({ size = 30 }: { size?: number }) {
  const user = useUserStore((s) => s.user);
  return (
    <span
      aria-hidden
      className="rounded-full flex items-center justify-center font-semibold flex-shrink-0 bg-[var(--surface-3)] text-[var(--text-primary)]"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {(user?.full_name ?? user?.email ?? " ").charAt(0).toUpperCase()}
    </span>
  );
}

/** Menu da conta: o que é do usuário, e não da tela, mora aqui. */
export function AccountMenu({ trigger, align = "end" }: { trigger: ReactNode; align?: "start" | "end" }) {
  const router = useRouter();
  const user = useUserStore((s) => s.user);
  const { dark, toggle } = useThemeToggle();
  const tickerVisible = useUIStore((s) => s.tickerVisible);
  const setTickerVisible = useUIStore((s) => s.setTickerVisible);
  const signOut = useLogout();
  const [feedback, setFeedback] = useState(false);

  return (
    <>
      <Menu trigger={trigger} align={align} width={244}>
        {user && (
          <div className="px-2.5 pt-1.5 pb-2">
            <p className="text-[13.5px] font-medium truncate">{user.full_name ?? user.email}</p>
            {user.full_name && <p className="text-[12px] text-[var(--text-muted)] truncate">{user.email}</p>}
          </div>
        )}
        <MenuSeparator />
        <MenuItem icon={Settings} onSelect={() => router.push("/settings")}>Configurações</MenuItem>
        <MenuItem icon={dark ? Sun : Moon} onSelect={toggle}>{dark ? "Usar tema claro" : "Usar tema escuro"}</MenuItem>
        {!tickerVisible && (
          <MenuItem icon={ChartNoAxesColumn} onSelect={() => setTickerVisible(true)}>Mostrar faixa de mercado</MenuItem>
        )}
        <MenuSeparator />
        <MenuItem icon={BookOpen} onSelect={() => router.push("/ajuda")}>Central de ajuda</MenuItem>
        <MenuItem icon={MessageSquare} onSelect={() => setFeedback(true)}>Enviar feedback</MenuItem>
        <MenuSeparator />
        <MenuItem icon={LogOut} danger onSelect={signOut}>Sair</MenuItem>
      </Menu>
      {feedback && <FeedbackDialog onClose={() => setFeedback(false)} />}
    </>
  );
}
