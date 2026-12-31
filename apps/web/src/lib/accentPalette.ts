/** Cores de destaque disponíveis nas Configurações.
 *
 * Cada tom faz dois papéis: preenchimento de botão e TEXTO (valores positivos,
 * links, item ativo). Por isso o par claro/escuro é escolhido para passar
 * 4.5:1 (WCAG AA) contra o fundo do tema, e onLight/onDark para passar por cima
 * do próprio tom. accentPalette.test.ts confere os quatro casos de cada cor. */
export interface AccentOption {
  id: string;
  label: string;
  light: string;
  dark: string;
  onLight: string;
  onDark: string;
}

const ON_DARK = "#04120D";
const ON_LIGHT_TEXT = "#FFFFFF";

export const ACCENT_PALETTE: AccentOption[] = [
  // Tem que bater com o fallback de --accent/--on-accent em globals.css: sem
  // isso, quem escolhe "Verde" explicitamente vê uma cor diferente de quem
  // nunca escolheu nada.
  { id: "green", label: "Verde", light: "#0B7A55", dark: "#67D9A6", onLight: ON_LIGHT_TEXT, onDark: ON_DARK },
  { id: "blue", label: "Azul", light: "#1D5FD1", dark: "#7FB0FF", onLight: ON_LIGHT_TEXT, onDark: ON_DARK },
  { id: "purple", label: "Roxo", light: "#6B3FD4", dark: "#B49CF7", onLight: ON_LIGHT_TEXT, onDark: ON_DARK },
  { id: "pink", label: "Rosa", light: "#BE1F66", dark: "#F48FC0", onLight: ON_LIGHT_TEXT, onDark: ON_DARK },
  { id: "orange", label: "Laranja", light: "#A34F00", dark: "#F6AE62", onLight: ON_LIGHT_TEXT, onDark: ON_DARK },
  { id: "cyan", label: "Ciano", light: "#0A6C84", dark: "#6ACFE0", onLight: ON_LIGHT_TEXT, onDark: ON_DARK },
];

export const DEFAULT_ACCENT_ID = "green";

export function getAccentOption(id: string): AccentOption {
  return ACCENT_PALETTE.find((a) => a.id === id) ?? ACCENT_PALETTE[0];
}
