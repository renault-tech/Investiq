"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Check, Minus, Plus } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Panel } from "@/components/ui/Panel";
import { Segmented } from "@/components/ui/Segmented";
import { Switch } from "@/components/ui/Switch";
import { ACCENT_PALETTE } from "@/lib/accentPalette";
import { useSettings, usePatchSettings } from "@/hooks/useSettings";
import { useUIStore } from "@/store/useUIStore";
import { SettingRow } from "./SettingRow";

const STEP = "w-9 h-9 rounded-[8px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] disabled:opacity-40";

export function AppearanceSection() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { data: settings } = useSettings();
  const patch = usePatchSettings();
  const ui = useUIStore(useShallow((s) => ({
    fontScale: s.fontScale, setFontScale: s.setFontScale, accentColorId: s.accentColorId, setAccentColor: s.setAccentColor,
    density: s.density, setDensity: s.setDensity, tickerVisible: s.tickerVisible, setTickerVisible: s.setTickerVisible,
  })));

  return (
    <Panel title="Aparência e avisos">
      <SettingRow label="Tema">
        <Segmented
          ariaLabel="Tema"
          value={mounted ? theme ?? "dark" : "dark"}
          onChange={setTheme}
          options={[{ value: "light", label: "Claro" }, { value: "dark", label: "Escuro" }, { value: "system", label: "Do aparelho" }]}
        />
      </SettingRow>
      <SettingRow label="Cor de destaque">
        <div role="group" aria-label="Cor de destaque" className="flex gap-1">
          {ACCENT_PALETTE.map((o) => {
            const active = ui.accentColorId === o.id;
            const dark = mounted && resolvedTheme !== "light";
            return (
              <button key={o.id} type="button" onClick={() => ui.setAccentColor(o.id)} aria-label={o.label} aria-pressed={active} title={o.label}
                className="w-9 h-9 rounded-full flex items-center justify-center">
                <span className="w-[26px] h-[26px] rounded-full flex items-center justify-center"
                  style={{ background: dark ? o.dark : o.light, color: dark ? o.onDark : o.onLight, boxShadow: active ? "0 0 0 2px var(--surface), 0 0 0 4px var(--text-primary)" : "none" }}>
                  {active && <Check size={14} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
      </SettingRow>
      <SettingRow label="Tamanho do texto">
        <div className="inline-flex items-center rounded-[11px] border border-[var(--border)] bg-[var(--surface-2)]">
          <button type="button" aria-label="Diminuir texto" disabled={ui.fontScale <= 0.8} onClick={() => ui.setFontScale(Math.round((ui.fontScale - 0.05) * 100) / 100)} className={STEP}><Minus size={16} /></button>
          <span className="w-12 text-center text-[13px] tabular-nums" aria-live="polite">{Math.round(ui.fontScale * 100)}%</span>
          <button type="button" aria-label="Aumentar texto" disabled={ui.fontScale >= 1.5} onClick={() => ui.setFontScale(Math.round((ui.fontScale + 0.05) * 100) / 100)} className={STEP}><Plus size={16} /></button>
        </div>
      </SettingRow>
      <SettingRow label="Linhas das tabelas" hint="Compactas mostram mais itens sem rolar.">
        <Segmented ariaLabel="Linhas das tabelas" value={ui.density} onChange={ui.setDensity}
          options={[{ value: "comfortable", label: "Espaçadas" }, { value: "compact", label: "Compactas" }]} />
      </SettingRow>
      <div className="pt-2.5 border-t border-[var(--border)]">
        <Switch label="Faixa de mercado no topo" checked={ui.tickerVisible} onChange={ui.setTickerVisible} />
        <Switch
          label="Avisos de preço"
          hint="Quando um ativo chega ao valor que você marcou."
          checked={settings?.notify_price_alerts ?? true}
          disabled={!settings}
          onChange={(v) => patch.mutate({ notify_price_alerts: v })}
        />
      </div>
    </Panel>
  );
}
