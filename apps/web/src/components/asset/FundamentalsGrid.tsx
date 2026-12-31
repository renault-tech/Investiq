"use client";

import { formatTickerPrice, tickerCurrency } from "@/lib/market-instruments";
import type { AssetFundamentals } from "@/lib/market-api";
import { formatPercent } from "@/lib/number-format";
import { Panel } from "@/components/ui/Panel";
import { Skeleton } from "@/components/ui/Skeleton";

const ratio = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
/** As fontes devolvem fração (0,065); acima de 1 já veio em porcentagem. */
const percent = (v: number) => formatPercent(Math.abs(v) <= 1 ? v * 100 : v, 1);

export function FundamentalsGrid({ ticker, fundamentals: f, isLoading }: { ticker: string; fundamentals?: AssetFundamentals; isLoading: boolean }) {
  const price = (v: number) => formatTickerPrice(ticker, v);
  const compact = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: tickerCurrency(ticker), notation: "compact", maximumFractionDigits: 1 });
  const rows: [string, string, number | null | undefined, (v: number) => string][] = [
    ["Preço sobre lucro", "P/L", f?.p_l, ratio],
    ["Preço sobre patrimônio", "P/VP", f?.p_vp, ratio],
    ["Dividendos em 12 meses", "DY", f?.dividend_yield, percent],
    ["Retorno sobre patrimônio", "ROE", f?.roe, percent],
    ["Margem líquida", "", f?.net_margin, percent],
    ["Lucro por ação", "LPA", f?.lpa, price],
    ["Patrimônio por ação", "VPA", f?.vpa, price],
    ["Valor de mercado", "", f?.market_cap, compact],
    ["Máxima em 52 semanas", "", f?.week52_high, price],
    ["Mínima em 52 semanas", "", f?.week52_low, price],
  ];
  const known = rows.filter(([, , v]) => v != null);

  return (
    <Panel title="Fundamentos">
      {isLoading ? <div className="flex flex-col gap-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-5" />)}</div> : known.length === 0 ? (
        <p className="text-[13.5px] text-[var(--text-secondary)]">A fonte de dados não traz fundamentos deste ativo.</p>
      ) : (
        <dl className="divide-y divide-[var(--border)] -my-2">
          {known.map(([label, short, value, format]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px]">
              <dt className="text-[var(--text-secondary)]">{label}{short && <span className="text-[12.5px] text-[var(--text-muted)]"> {short}</span>}</dt>
              <dd className="font-medium tabular-nums">{format(value as number)}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}
