import {
  ArrowLeftRight, BookOpen, CalendarDays, CreditCard, FileText, House, Landmark, LineChart, LucideIcon,
  PieChart, Receipt, Settings, SquareActivity, Target, Telescope, Upload,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Menu principal, na ordem de uso: o dia a dia do dinheiro primeiro, depois o
 *  patrimônio, por fim o que se consulta de vez em quando. */
export const NAV_GROUPS: { title: string | null; items: NavItem[] }[] = [
  { title: null, items: [{ href: "/overview", label: "Visão geral", icon: House }] },
  {
    title: "Dia a dia",
    items: [
      { href: "/finances", label: "Finanças", icon: PieChart },
      { href: "/transactions", label: "Transações", icon: ArrowLeftRight },
      { href: "/finances/contas", label: "Contas", icon: Landmark },
      { href: "/finances/cards", label: "Cartões", icon: CreditCard },
    ],
  },
  {
    title: "Patrimônio",
    items: [
      { href: "/investments", label: "Investimentos", icon: LineChart },
      { href: "/trader", label: "Trader", icon: SquareActivity },
      { href: "/goals", label: "Metas", icon: Target },
    ],
  },
  {
    title: "Documentos",
    items: [
      { href: "/reports", label: "Relatórios", icon: FileText },
      { href: "/taxes", label: "Impostos e IR", icon: Receipt },
    ],
  },
];

/** Telas alcançáveis pela busca, mas que não ocupam lugar no menu: as abas de
 *  Finanças já estão a um clique dentro dela. */
export const SECONDARY_NAV: NavItem[] = [
  { href: "/finances/calendario", label: "Calendário de contas", icon: CalendarDays },
  { href: "/finances/analise", label: "Análise de gastos", icon: PieChart },
  { href: "/finances/planejamento", label: "Planejamento", icon: Telescope },
  { href: "/finances/importar", label: "Importar extrato", icon: Upload },
  { href: "/analysis", label: "Análise da carteira", icon: FileText },
  { href: "/settings", label: "Configurações", icon: Settings },
  { href: "/ajuda", label: "Ajuda", icon: BookOpen },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** Prefixo mais longo vence: sem isso /finances/cards acenderia "Finanças"
 *  junto de "Cartões". */
export function activeNavHref(pathname: string, items: { href: string }[] = NAV_ITEMS): string | undefined {
  return items
    .filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}
