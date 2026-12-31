import { parseBRNumber } from "./number-format";

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const PLAIN = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatBRL(value: number): string {
  return BRL.format(Number.isFinite(value) ? value : 0).replace(/\u00a0/g, " ");
}

export function formatPlain(value: number): string {
  return PLAIN.format(value);
}

/** Valor digitado, aceitando uma conta simples: "120+35,50", "300/3", "89,90*2".
 *  Quem divide o mercado ou soma recibos não precisa sair do campo. Sem
 *  precedência surpresa: × e ÷ antes de + e −, como na calculadora do celular. */
export function evaluateAmount(raw: string): number | null {
  const text = raw.replace(/R\$/gi, "").replace(/\s/g, "").replace(/[x×]/gi, "*").replace(/÷/g, "/");
  if (!text) return null;
  const tokens = text.match(/[\d.,]+|[+\-*/]/g);
  if (!tokens || tokens.join("") !== text) return null;
  const values: number[] = [];
  const ops: string[] = [];
  let expectNumber = true;
  for (const token of tokens) {
    const isOp = /^[+\-*/]$/.test(token);
    if (isOp === expectNumber) return null;
    if (isOp) ops.push(token);
    else {
      const n = parseBRNumber(token);
      if (n === null) return null;
      if (ops.at(-1) === "*") { ops.pop(); values.push(values.pop()! * n); }
      else if (ops.at(-1) === "/") { ops.pop(); if (n === 0) return null; values.push(values.pop()! / n); }
      else values.push(n);
    }
    expectNumber = !expectNumber;
  }
  if (expectNumber) return null;
  let total = values[0];
  ops.forEach((op, i) => { total = op === "+" ? total + values[i + 1] : total - values[i + 1]; });
  return Math.round(total * 100) / 100;
}

/** Cor de uma variação. O que arredonda para zero fica neutro: 0,00% em verde
 *  diria que subiu. */
export function changeColor(value: number): string {
  if (Math.abs(value) < 0.005) return "var(--text-secondary)";
  return value > 0 ? "var(--accent)" : "var(--danger)";
}
