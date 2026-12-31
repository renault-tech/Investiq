"use client";

import { useEffect, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { useAccounts } from "@/hooks/useAccounts";
import { useCards } from "@/hooks/useCards";
import { buildHolderOptions } from "@/lib/holders";

/** De quem é a conta ou o cartão. Os nomes já usados aparecem na lista; um novo
 *  se cria digitando. Vazio = de quem usa o app. */
export function HolderSelect({ value, onChange }: { value: string; onChange: (holder: string) => void }) {
  const { data: accounts = [] } = useAccounts();
  const { data: cards = [] } = useCards();
  const [created, setCreated] = useState<string[]>([]);
  const names = useMemo(
    () => [...new Set([...accounts, ...cards].map((i) => i.holder).concat(created, value).filter((h): h is string => !!h))].sort(),
    [accounts, cards, created, value]
  );
  return (
    <Select
      label="Titular"
      value={value}
      onChange={onChange}
      searchable
      onCreate={(name) => { setCreated((c) => [...c, name]); onChange(name); }}
      options={[{ value: "", label: "Eu" }, ...names.map((name) => ({ value: name, label: name }))]}
      hint="Para separar o que é de outra pessoa que você administra."
    />
  );
}

/** Filtro por titular. Some quando só existe um. */
export function HolderFilter({ value, onChange }: { value: string; onChange: (holder: string) => void }) {
  const { data: accounts = [] } = useAccounts();
  const { data: cards = [] } = useCards();
  const options = useMemo(() => buildHolderOptions(accounts, cards), [accounts, cards]);
  const known = options.some((o) => o.value === value);
  useEffect(() => { if (value && options.length > 0 && !known) onChange(""); }, [value, known, options.length, onChange]);
  if (options.length < 2) return null;
  return <Select size="sm" ariaLabel="Filtrar por titular" value={value} onChange={onChange} options={options} />;
}
