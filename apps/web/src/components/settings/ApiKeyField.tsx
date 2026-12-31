"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { ApiKeysUpdate } from "@/lib/settings-api";
import { useUpdateApiKeys } from "@/hooks/useSettings";

/** Chave de um serviço. Depois de salva só dá para trocar ou remover. */
export function ApiKeyField({ field, label, configured }: { field: keyof ApiKeysUpdate; label: string; configured: boolean }) {
  const save = useUpdateApiKeys();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const close = () => { setEditing(false); setValue(""); };

  if (configured && !editing) {
    return (
      <div className="flex items-center gap-2">
        <p className="flex-1 min-w-0 text-[14px]">{label}<span className="block text-[12.5px] text-[var(--accent)]">Salva e criptografada</span></p>
        <Button size="sm" variant="ghost" loading={save.isPending} onClick={() => save.mutate({ [field]: "" })}>Remover</Button>
        <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>Trocar</Button>
      </div>
    );
  }
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) save.mutate({ [field]: value.trim() }, { onSuccess: close }); }}>
      <div className="flex-1 min-w-0"><PasswordInput label={label} autoComplete="off" spellCheck={false} placeholder="Cole aqui" autoFocus={editing} value={value} onChange={(e) => setValue(e.target.value)} /></div>
      {editing && <Button variant="ghost" onClick={close} type="button">Cancelar</Button>}
      <Button type="submit" variant="secondary" loading={save.isPending} disabled={!value.trim()}>Salvar</Button>
    </form>
  );
}
