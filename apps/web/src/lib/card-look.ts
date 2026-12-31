import type { BillStatus, CreditCard } from "./cards-api";

/** Cores de plástico: escuras o bastante para letra branca em cima. */
export const CARD_COLORS = [
  "#7A1FA2", "#E8590C", "#0B4F9E", "#0B7A55", "#B3261E", "#C99700", "#4A5560", "#1B1F24",
] as const;
/** Na mesma ordem, para quem ouve a tela em vez de ver. */
export const CARD_COLOR_NAMES = ["Roxo", "Laranja", "Azul", "Verde", "Vermelho", "Dourado", "Grafite", "Preto"];

export function cardColor(card: Pick<CreditCard, "color">, index = 0): string {
  return card.color ?? CARD_COLORS[(index + 6) % CARD_COLORS.length];
}

const ACCOUNT_COLORS = ["#3B82F6", "#D97706", "#0D9488", "#C026D3", "#65A30D", "#E11D48", "#64748B"];

/** Cor da conta; sem uma escolhida, cada conta ainda ganha a sua. */
export function accountColor(account: { color: string | null }, index = 0): string {
  return account.color ?? ACCOUNT_COLORS[Math.max(0, index) % ACCOUNT_COLORS.length];
}

/** O tom escolhido escurecido: garante contraste com branco em qualquer cor. */
export function plastic(color: string): string {
  return `linear-gradient(135deg, color-mix(in srgb, ${color} 72%, #0b0e11), color-mix(in srgb, ${color} 38%, #0b0e11))`;
}

export const BRAND_LABELS: Record<NonNullable<CreditCard["brand"]>, string> = {
  visa: "Visa", mastercard: "Mastercard", elo: "Elo", amex: "American Express", other: "Outra",
};

export const BILL_STATUS: Record<BillStatus, { label: string; color: string }> = {
  future: { label: "Futura", color: "var(--text-secondary)" },
  open: { label: "Aberta", color: "var(--text-secondary)" },
  closed: { label: "Fechada", color: "var(--warning)" },
  partial: { label: "Paga em parte", color: "var(--warning)" },
  overdue: { label: "Vencida", color: "var(--danger)" },
  paid: { label: "Paga", color: "var(--accent)" },
  empty: { label: "Sem compras", color: "var(--text-muted)" },
};
