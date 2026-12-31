"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, MoreHorizontal, Plus, Settings2, Wallet } from "lucide-react";
import { assetTypeLabel, formatCurrencyExact } from "@/components/charts/chartTheme";
import { Sparkline } from "@/components/trader/Sparkline";
import { EmptyState } from "@/components/ui/EmptyState";
import { Menu, MenuItem } from "@/components/ui/Menu";
import { SearchField } from "@/components/ui/SearchField";
import { Skeleton } from "@/components/ui/Skeleton";
import { useMarketQuotes, useSparklines } from "@/hooks/useAssetData";
import { useMask } from "@/hooks/useMask";
import { formatBRL } from "@/lib/money";
import { formatPercent, formatQuantity } from "@/lib/number-format";
import type { PositionSummary } from "@/lib/portfolio-api";

type SortKey = "name" | "value" | "result" | "day" | "weight";
const plainText = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const isFixed = (p: PositionSummary) => p.asset_type === "cash" || p.asset_type === "fixed_income_br";
/** Reserva e renda fixa têm um código interno ("CX-…") que não diz nada. */
export const positionName = (p: PositionSummary) => (p.ticker.startsWith("CX-") ? p.asset_name : p.ticker);

export function PositionsTable({ positions, isLoading, onAddTransaction, onManage, toolbar }: {
  positions: PositionSummary[];
  isLoading: boolean;
  onAddTransaction: (position: PositionSummary) => void;
  onManage: (position: PositionSummary) => void;
  toolbar?: React.ReactNode;
}) {
  const mask = useMask();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "value", desc: true });

  const tickers = positions.filter((p) => !isFixed(p)).map((p) => p.ticker);
  const { data: quotes = [] } = useMarketQuotes(tickers);
  const { data: sparklines = [] } = useSparklines(tickers);
  const dayOf = useMemo(() => new Map(quotes.map((q) => [q.ticker, q.change_pct])), [quotes]);
  const closesOf = useMemo(() => new Map(sparklines.map((s) => [s.ticker, s.closes])), [sparklines]);

  const rows = useMemo(() => {
    const q = plainText(query.trim());
    const value = (p: PositionSummary) => ({ name: 0, value: p.market_value_brl, result: p.pnl_percent, day: dayOf.get(p.ticker) ?? -Infinity, weight: p.weight })[sort.key];
    return positions
      .filter((p) => !q || plainText(`${p.ticker} ${p.asset_name} ${p.broker ?? ""} ${assetTypeLabel(p.asset_type)}`).includes(q))
      .sort((a, b) => {
        // Só acompanhados vão sempre para o fim: não fazem parte do patrimônio.
        if ((a.quantity > 0) !== (b.quantity > 0)) return a.quantity > 0 ? -1 : 1;
        const diff = sort.key === "name" ? positionName(b).localeCompare(positionName(a)) : value(a) - value(b);
        return sort.desc ? -diff : diff;
      });
  }, [positions, query, sort, dayOf]);

  if (isLoading) return <div className="flex flex-col gap-2">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div>;
  if (positions.length === 0) return <EmptyState icon={Wallet} title="Nenhum ativo nesta carteira" description="Adicione ações, fundos, renda fixa ou a sua reserva." />;

  const manyPortfolios = new Set(positions.map((p) => p.portfolio_name)).size > 1;
  const hasTarget = positions.some((p) => p.target_weight != null);
  const th = (key: SortKey, label: string, className = "") => {
    const active = sort.key === key;
    const Icon = sort.desc ? ArrowDown : ArrowUp;
    return (
      <th scope="col" aria-sort={active ? (sort.desc ? "descending" : "ascending") : undefined} className={`font-normal ${className}`}>
        <button type="button" onClick={() => setSort({ key, desc: active ? !sort.desc : key !== "name" })} className={`inline-flex items-center gap-1 h-9 hover:text-[var(--text-primary)] ${active ? "text-[var(--text-primary)] font-medium" : ""}`}>
          {label}{active && <Icon size={13} aria-hidden />}
        </button>
      </th>
    );
  };
  const color = (v: number) => (Math.abs(v) < 0.005 ? "text-[var(--text-secondary)]" : v > 0 ? "text-[var(--accent)]" : "text-[var(--danger)]");
  const subtitle = (p: PositionSummary) => [p.ticker.startsWith("CX-") || p.asset_name === p.ticker ? assetTypeLabel(p.asset_type) : p.asset_name, p.broker, manyPortfolios && p.portfolio_name].filter(Boolean).join(", ");
  const name = (p: PositionSummary) => (isFixed(p) ? <span className="font-medium">{positionName(p)}</span> : <Link href={`/investments/${encodeURIComponent(p.ticker)}`} className="font-medium hover:underline underline-offset-2">{p.ticker}</Link>);
  const actions = (p: PositionSummary) => (
    <Menu trigger={<button type="button" aria-label={`Opções de ${positionName(p)}`} className="w-9 h-9 rounded-[9px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"><MoreHorizontal size={17} /></button>}>
      <MenuItem icon={Plus} onSelect={() => onAddTransaction(p)}>Lançar movimentação</MenuItem>
      <MenuItem icon={Settings2} onSelect={() => onManage(p)}>Editar e ver lançamentos</MenuItem>
    </Menu>
  );
  const rebalance = (p: PositionSummary) => p.rebalance_action && p.rebalance_action !== "hold" && p.rebalance_delta_units
    ? `${p.rebalance_action === "buy" ? "Comprar" : "Vender"} ${formatQuantity(Math.abs(p.rebalance_delta_units), 2)}` : null;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {positions.length > 6 && <SearchField value={query} onChange={setQuery} ariaLabel="Buscar ativo" placeholder="Buscar ativo, corretora ou classe" className="w-full sm:w-72" />}
        <div className="ml-auto flex items-center gap-2">{toolbar}</div>
      </div>

      {/* Celular: valor e resultado ao lado do nome, o resto na tela do ativo. */}
      <ul className="md:hidden divide-y divide-[var(--border)]">
        {rows.map((p) => (
          <li key={p.position_id} className="flex items-center gap-2 py-3">
            <span className="flex-1 min-w-0">
              <span className="block text-[14px] truncate">{name(p)}</span>
              <span className="block text-[12.5px] text-[var(--text-muted)] truncate">{subtitle(p)}</span>
            </span>
            {p.quantity > 0 ? (
              <span className="text-right tabular-nums">
                <span className="block text-[14px] font-medium">{mask(formatBRL(p.market_value_brl))}</span>
                {!isFixed(p) && <span className={`block text-[12.5px] ${color(p.pnl_percent)}`}>{formatPercent(p.pnl_percent, 1, { signed: true })}</span>}
              </span>
            ) : <span className="text-[12.5px] text-[var(--text-muted)]">Acompanhando</span>}
            {actions(p)}
          </li>
        ))}
      </ul>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-[13.5px] tabular-nums">
          <thead>
            <tr className="text-[12.5px] text-[var(--text-secondary)] text-right border-b border-[var(--border)] [&>th]:px-3 [&>th:first-child]:pl-0">
              {th("name", "Ativo", "text-left")}
              <th scope="col" className="font-normal">Quantidade</th>
              <th scope="col" className="font-normal">Preço</th>
              {th("day", "Hoje")}
              <th scope="col" className="font-normal hidden xl:table-cell">30 dias</th>
              {th("value", "Valor")}
              {th("result", "Resultado")}
              {th("weight", hasTarget ? "Peso e meta" : "Peso")}
              <th scope="col"><span className="sr-only">Opções</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const day = dayOf.get(p.ticker);
              const foreign = p.currency !== "BRL";
              const held = p.quantity > 0;
              const muted = <span className="text-[var(--text-muted)]">{"–"}</span>;
              return (
                <tr key={p.position_id} className="border-b border-[var(--border)] last:border-0 text-right hover:bg-[var(--surface-2)] transition-colors [&>td]:px-3 [&>td]:py-2.5 [&>td:first-child]:pl-0">
                  <td className="text-left max-w-[280px]">
                    <span className="block truncate">{name(p)}</span>
                    <span className="block text-[12.5px] text-[var(--text-muted)] truncate">{subtitle(p)}</span>
                  </td>
                  <td>
                    {held ? isFixed(p) ? muted : <>{mask(formatQuantity(p.quantity))}<span className="block text-[12.5px] text-[var(--text-muted)]">a {formatBRL(p.avg_cost)}</span></> : <span className="text-[var(--text-muted)]">Acompanhando</span>}
                  </td>
                  <td>
                    {isFixed(p) || !p.current_price ? muted : <>{formatBRL(p.current_price)}{foreign && p.current_price_native !== null && <span className="block text-[12.5px] text-[var(--text-muted)]">{formatCurrencyExact(p.current_price_native, p.currency)}</span>}</>}
                  </td>
                  <td>{day == null ? muted : <span className={color(day)}>{formatPercent(day, 2, { signed: true })}</span>}</td>
                  <td className="hidden xl:table-cell"><span className="inline-block align-middle">{isFixed(p) ? null : <Sparkline closes={closesOf.get(p.ticker) ?? []} />}</span></td>
                  <td className="font-medium">
                    {held ? <>{mask(formatBRL(p.market_value_brl))}{foreign && <span className="block text-[12.5px] font-normal text-[var(--text-muted)]">{mask(formatCurrencyExact(p.market_value_native, p.currency))}</span>}</> : muted}
                  </td>
                  <td>
                    {held && !isFixed(p) ? <span className={color(p.pnl_absolute)}>{p.pnl_absolute >= 0 ? "+" : "-"}{mask(formatBRL(Math.abs(p.pnl_absolute)))}<span className="block text-[12.5px]">{formatPercent(p.pnl_percent, 1, { signed: true })}</span></span> : muted}
                  </td>
                  <td className="w-[148px]">
                    {held || p.target_weight != null ? (
                      <>
                        <span>{formatPercent(p.weight * 100, 1)}{p.target_weight != null && <span className="text-[var(--text-muted)]"> de {formatPercent(p.target_weight * 100, 0)}</span>}</span>
                        <span className="relative block h-1 rounded-full bg-[var(--surface-3)] mt-1.5">
                          <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--text-muted)]" style={{ width: `${Math.min(100, p.weight * 100)}%` }} />
                          {p.target_weight != null && <span className="absolute -top-[3px] h-2.5 w-0.5 rounded bg-[var(--text-primary)]" style={{ left: `${Math.min(99, p.target_weight * 100)}%` }} />}
                        </span>
                        {rebalance(p) && <span className="block text-[12.5px] text-[var(--text-secondary)] mt-1">{rebalance(p)}</span>}
                      </>
                    ) : muted}
                  </td>
                  <td className="w-12">{actions(p)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="py-8 text-center text-[13.5px] text-[var(--text-muted)]">Nenhum ativo com “{query}”.</p>}
    </div>
  );
}
