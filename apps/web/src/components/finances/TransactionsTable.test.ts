import { describe, expect, it } from "vitest";
import { sortTransactions } from "./TransactionsTable";
import type { FinanceTransaction } from "@/lib/finance-api";

/** Só os campos que a ordenação lê; o resto do tipo não interessa aqui. */
function txn(over: Partial<FinanceTransaction>): FinanceTransaction {
  return {
    id: over.id ?? "x",
    day: "2026-06-10T00:00:00Z",
    description: "",
    amount: 0,
    ...over,
  } as FinanceTransaction;
}

describe("sortTransactions", () => {
  it("ordena valor por número mesmo se vier string, não por texto", () => {
    // listTransactions já coage Decimal-como-string na fronteira, então na
    // prática chega número. Este caso trava o comportamento defensivo: se a
    // coerção sumir, a comparação lexicográfica poria "900" acima de "1000"
    // — sem erro de tipo, só a ordem errada na tela.
    const rows = [
      txn({ id: "mil", amount: "1000.00000000" as unknown as number }),
      txn({ id: "novecentos", amount: "900.00000000" as unknown as number }),
      txn({ id: "dez-mil", amount: "10000.00000000" as unknown as number }),
    ];
    expect(sortTransactions(rows, "amount", "asc").map((t) => t.id)).toEqual([
      "novecentos", "mil", "dez-mil",
    ]);
    expect(sortTransactions(rows, "amount", "desc").map((t) => t.id)).toEqual([
      "dez-mil", "mil", "novecentos",
    ]);
  });

  it("ordena pelo dia mostrado na coluna", () => {
    const rows = [
      txn({ id: "junho", day: "2026-06-10T00:00:00Z" }),
      // Comprado em abril, fatura que vence em julho: a coluna mostra abril.
      txn({ id: "abril", day: "2026-04-02T00:00:00Z", due_date: "2026-07-10T00:00:00Z" }),
      txn({ id: "maio", day: "2026-05-30T00:00:00Z" }),
    ];
    expect(sortTransactions(rows, "day", "asc").map((t) => t.id)).toEqual(["abril", "maio", "junho"]);
  });

  it("no mesmo dia mantém a ordem que veio do servidor, qualquer que seja a hora", () => {
    const rows = [txn({ id: "novo", day: "2026-06-10T00:00:00Z" }), txn({ id: "antigo", day: "2026-06-10T12:00:00Z" })];
    expect(sortTransactions(rows, "day", "desc").map((t) => t.id)).toEqual(["novo", "antigo"]);
  });

  it("ordena por descrição e trata descrição vazia", () => {
    const rows = [
      txn({ id: "b", description: "Boleto" }),
      txn({ id: "sem", description: null as unknown as string }),
      txn({ id: "a", description: "Aluguel" }),
    ];
    expect(sortTransactions(rows, "description", "asc").map((t) => t.id)).toEqual([
      "sem", "a", "b",
    ]);
  });

  it("não muta a lista recebida", () => {
    const rows = [txn({ id: "a", amount: 2 }), txn({ id: "b", amount: 1 })];
    sortTransactions(rows, "amount", "asc");
    expect(rows.map((t) => t.id)).toEqual(["a", "b"]);
  });
});
