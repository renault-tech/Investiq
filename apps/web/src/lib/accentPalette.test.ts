import { describe, expect, it } from "vitest";
import { ACCENT_PALETTE } from "./accentPalette";

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("cores de destaque", () => {
  it.each(ACCENT_PALETTE)("$label é legível como texto e como botão nos dois temas", (c) => {
    // Fundos mais desfavoráveis de cada tema: página no claro, cartão no escuro.
    expect(contrast(c.light, "#EEF1F3")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.dark, "#1B2026")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onLight, c.light)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onDark, c.dark)).toBeGreaterThanOrEqual(4.5);
  });
});
