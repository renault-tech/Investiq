"use client";

import { useEffect, useRef, useState } from "react";
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useTheme } from "next-themes";
import { Bar, AssetIndicators } from "@/lib/market-api";
import { formatBR } from "@/lib/dates";
import { formatTickerPrice } from "@/lib/market-instruments";
import { formatPercent } from "@/lib/number-format";
import { BAND_COLOR, EMA_COLORS, MACD_COLORS, RSI_COLOR, SMA_COLORS, type ChartLayers } from "./chart-colors";
import { changeColor } from "@/lib/money";

const UP_COLOR = "#0FA37F";
const DOWN_COLOR = "#E5484D";

interface CandlestickChartProps {
  ticker: string;
  bars: Bar[];
  indicators?: AssetIndicators;
  layers: ChartLayers;
  /** Altura do painel de preço, em px. */
  height?: number;
}

function toTime(iso: string): UTCTimestamp {
  return Math.floor(new Date(iso).getTime() / 1000) as UTCTimestamp;
}

export function CandlestickChart({ ticker, bars, indicators, layers, height = 400 }: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const { resolvedTheme } = useTheme();

  // A vela sob o cursor, lida em texto acima do gráfico.
  const [hovered, setHovered] = useState<number | null>(null);
  const paneCount = 1 + (layers.rsi ? 1 : 0) + (layers.macd ? 1 : 0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || bars.length === 0) return;

    const styles = getComputedStyle(document.documentElement);
    const textMuted = styles.getPropertyValue("--text-muted").trim() || "#94A3B8";
    const border = styles.getPropertyValue("--border").trim() || "#E2E8F0";
    const grid = styles.getPropertyValue("--grid-line").trim() || border;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: textMuted,
        fontFamily: getComputedStyle(container).fontFamily,
        fontSize: 12,
        panes: { separatorColor: border, separatorHoverColor: border },
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: grid },
      },
      localization: { locale: "pt-BR", priceFormatter: (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: v >= 10000 ? 0 : 2, minimumFractionDigits: v >= 10000 ? 0 : 2 }) },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderColor: border, timeVisible: false },
      handleScroll: { mouseWheel: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false },
      autoSize: true,
      crosshair: { mode: 0 },
    });
    chartRef.current = chart;

    // Candles + volume no pane principal
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: UP_COLOR,
      downColor: DOWN_COLOR,
      borderUpColor: UP_COLOR,
      borderDownColor: DOWN_COLOR,
      wickUpColor: UP_COLOR,
      wickDownColor: DOWN_COLOR,
    });
    candleSeries.setData(
      bars.map((b) => ({ time: toTime(b.date), open: b.open, high: b.high, low: b.low, close: b.close }))
    );

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: "volume",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volumeSeries.setData(
      bars.map((b) => ({
        time: toTime(b.date),
        value: b.volume,
        color: b.close >= b.open ? `${UP_COLOR}66` : `${DOWN_COLOR}66`,
      }))
    );

    const addLine = (
      points: { date: string; value: number | null }[],
      color: string,
      paneIndex = 0,
      lineWidth: 1 | 2 = 2,
      style: number = 0,
    ) => {
      const series = chart.addSeries(
        LineSeries,
        {
          color,
          lineWidth,
          lineStyle: style,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerRadius: 3,
        },
        paneIndex
      );
      series.setData(
        points
          .filter((p) => p.value !== null)
          .map((p) => ({ time: toTime(p.date), value: p.value as number }))
      );
      return series;
    };

    // Overlays no pane principal
    if (indicators) {
      if (layers.sma) {
        for (const series of indicators.sma) {
          addLine(series.points, SMA_COLORS[series.period] ?? BAND_COLOR, 0, 1);
        }
      }
      if (layers.ema) {
        for (const series of indicators.ema) {
          addLine(series.points, EMA_COLORS[series.period] ?? BAND_COLOR, 0, 1);
        }
      }
      if (layers.bollinger) {
        addLine(indicators.bollinger.map((p) => ({ date: p.date, value: p.upper })), BAND_COLOR, 0, 1, 2);
        addLine(indicators.bollinger.map((p) => ({ date: p.date, value: p.middle })), BAND_COLOR, 0, 1, 0);
        addLine(indicators.bollinger.map((p) => ({ date: p.date, value: p.lower })), BAND_COLOR, 0, 1, 2);
      }

      // Panes secundários
      let nextPane = 1;
      if (layers.rsi) {
        const rsiPane = nextPane++;
        const rsiSeries = addLine(
          indicators.rsi.map((p) => ({ date: p.date, value: p.rsi })),
          RSI_COLOR,
          rsiPane
        );
        rsiSeries.createPriceLine({ price: 70, color: textMuted, lineWidth: 1, lineStyle: 2, title: "70" });
        rsiSeries.createPriceLine({ price: 30, color: textMuted, lineWidth: 1, lineStyle: 2, title: "30" });
      }
      if (layers.macd) {
        const macdPane = nextPane++;
        const histSeries = chart.addSeries(
          HistogramSeries,
          { priceLineVisible: false, lastValueVisible: false },
          macdPane
        );
        histSeries.setData(
          indicators.macd
            .filter((p) => p.histogram !== null)
            .map((p) => ({
              time: toTime(p.date),
              value: p.histogram as number,
              color: (p.histogram as number) >= 0 ? `${UP_COLOR}99` : `${DOWN_COLOR}99`,
            }))
        );
        addLine(indicators.macd.map((p) => ({ date: p.date, value: p.macd })), MACD_COLORS.line, macdPane, 1);
        addLine(indicators.macd.map((p) => ({ date: p.date, value: p.signal })), MACD_COLORS.signal, macdPane, 1);
      }

      // Pane principal maior que os secundários
      const panes = chart.panes();
      if (panes.length > 1) {
        panes[0].setStretchFactor(3);
        for (let i = 1; i < panes.length; i++) panes[i].setStretchFactor(1);
      }
    }

    const indexByTime = new Map(bars.map((b, i) => [toTime(b.date), i]));
    chart.subscribeCrosshairMove((e) => setHovered(e.time === undefined ? null : indexByTime.get(e.time as UTCTimestamp) ?? null));
    chart.timeScale().fitContent();

    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [ticker, bars, indicators, layers, resolvedTheme]);

  const index = hovered !== null && hovered < bars.length ? hovered : bars.length - 1;
  const bar = bars[index];
  const previous = bars[index - 1];
  const change = previous?.close ? (bar.close / previous.close - 1) * 100 : null;
  const price = (v: number) => formatTickerPrice(ticker, v);

  return (
    <div>
      {bar && (
        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[12.5px] tabular-nums text-[var(--text-secondary)] mb-2 min-h-5">
          <span className="text-[var(--text-primary)] font-medium">{formatBR(bar.date.slice(0, 10))}</span>
          <span>Abertura {price(bar.open)}</span>
          <span>Máxima {price(bar.high)}</span>
          <span>Mínima {price(bar.low)}</span>
          <span>Fechamento <b className="font-medium text-[var(--text-primary)]">{price(bar.close)}</b></span>
          {change !== null && <span style={{ color: changeColor(change) }}>{formatPercent(change, 2, { signed: true })}</span>}
        </div>
      )}
      <div
        ref={containerRef}
        className="w-full"
        style={{ height: height + (paneCount - 1) * 120 }}
        role="img"
        aria-label={`Gráfico de velas de ${ticker} com ${bars.length} pregões. Último fechamento ${price(bars[bars.length - 1]?.close ?? 0)}`}
      />
    </div>
  );
}
