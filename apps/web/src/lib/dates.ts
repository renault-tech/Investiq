/** Datas de calendário como "AAAA-MM-DD", sem fuso: um lançamento do dia 5 é do
 *  dia 5 em qualquer lugar. `new Date("2027-01-05")` seria meia-noite UTC, ou
 *  seja, dia 4 à noite no Brasil. */

export const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function fromISODate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, days: number): string {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

/** "2027-01" + n meses. */
export function addMonths(month: string, count: number): string {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + count;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** Primeiro e último instante do mês, como a API espera (dias em UTC). */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  return { from: new Date(Date.UTC(y, m - 1, 1)).toISOString(), to: new Date(Date.UTC(y, m, 0, 23, 59, 59)).toISOString() };
}

/** "janeiro" no ano corrente, "janeiro de 2026" fora dele. */
export function monthLabel(month: string, { short = false, year = "auto" }: { short?: boolean; year?: "auto" | "always" } = {}): string {
  const [y, m] = month.split("-").map(Number);
  const name = (short ? MONTHS_SHORT : MONTHS)[m - 1];
  if (year === "auto" && y === new Date().getFullYear()) return name;
  return short ? `${name}/${String(y).slice(2)}` : `${name} de ${y}`;
}

/** Para o mês no começo da linha: os nomes vêm em minúscula. */
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function formatBR(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** "5 jan" ou "5 jan 2026" se for de outro ano. */
export function formatDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]}${y === new Date().getFullYear() ? "" : ` ${y}`}`;
}

/** Hoje, ontem, amanhã; perto disso, "em 5 dias"; senão a data. */
/** Primeiro registro de cada mês, em passo constante, para no máximo `max`
 *  rótulos no eixo. Sem isso o gráfico pula meses sem padrão. */
export function monthTicks(dates: string[], max = 7): string[] {
  const firsts = dates.filter((d, i) => i > 0 && d.slice(0, 7) !== dates[i - 1].slice(0, 7));
  const step = Math.max(1, Math.ceil(firsts.length / max));
  return firsts.filter((_, i) => i % step === 0);
}

export function relativeDay(iso: string): string {
  const diff = Math.round((fromISODate(iso).getTime() - fromISODate(todayISO()).getTime()) / 86_400_000);
  if (diff === 0) return "hoje";
  if (diff === -1) return "ontem";
  if (diff === 1) return "amanhã";
  if (diff > 1 && diff <= 7) return `em ${diff} dias`;
  return formatDay(iso);
}

/** Aceita "5/1", "05/01/27", "05012027", "5" (dia do mês corrente). */
export function parseBRDate(raw: string): string | null {
  const text = raw.trim();
  const now = new Date();
  let parts = text.split(/[^\d]+/).filter(Boolean);
  if (parts.length === 1 && parts[0].length > 2) {
    const s = parts[0];
    parts = [s.slice(0, 2), s.slice(2, 4), s.slice(4)].filter(Boolean);
  }
  if (parts.length === 0 || parts.length > 3) return null;
  const day = Number(parts[0]);
  const month = parts[1] ? Number(parts[1]) : now.getMonth() + 1;
  let year = parts[2] ? Number(parts[2]) : now.getFullYear();
  if (year < 100) year += 2000;
  const date = new Date(year, month - 1, day);
  const valid = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return valid && year >= 1970 && year <= 2100 ? toISODate(date) : null;
}
