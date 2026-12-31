"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { MoneyField } from "@/components/ui/MoneyField";
import { Segmented } from "@/components/ui/Segmented";
import { useContributeToGoal, useSaveGoal } from "@/hooks/useGoals";
import { addDays, todayISO } from "@/lib/dates";
import { monthsLeft } from "@/lib/goal-plan";
import type { Goal } from "@/lib/goals-api";
import { formatBRL } from "@/lib/money";

const IDEAS = ["Reserva de emergência", "Viagem", "Entrada do imóvel", "Trocar de carro", "Faculdade dos filhos"];

export function GoalModal({ goal, taken = [], onClose }: { goal?: Goal; /** Nomes já usados, para não sugerir de novo. */ taken?: string[]; onClose: () => void }) {
  const save = useSaveGoal();
  const [name, setName] = useState(goal?.name ?? "");
  const [amount, setAmount] = useState<number | null>(goal?.target_amount ?? null);
  const [date, setDate] = useState(goal?.target_date?.slice(0, 10) ?? "");
  const ready = !!name.trim() && !!amount && amount > 0;
  const left = amount ? Math.max(0, amount - (goal?.current_amount ?? 0)) : 0;
  const months = date ? monthsLeft(date) : 0;
  const ideas = IDEAS.filter((i) => !taken.some((t) => t.toLowerCase() === i.toLowerCase()));

  const submit = () => { if (ready) save.mutate({ id: goal?.id, name: name.trim(), target_amount: amount!, target_date: date || null }, { onSuccess: onClose }); };

  return (
    <Modal
      title={goal ? "Editar meta" : "Nova meta"}
      onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" form="goal-form" disabled={!ready} loading={save.isPending}>{goal ? "Salvar" : "Criar meta"}</Button></>}
    >
      <form id="goal-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus placeholder="Viagem para a praia" />
        {!goal && !name && ideas.length > 0 && (
          <div className="flex flex-wrap gap-2 -mt-1">
            {ideas.map((i) => <button key={i} type="button" onClick={() => setName(i)} className="h-8 px-3 rounded-full border border-[var(--border)] text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors">{i}</button>)}
          </div>
        )}
        <div className="grid sm:grid-cols-2 gap-4">
          <MoneyField label="Quanto quer juntar" value={amount} onChange={setAmount} />
          <DateField label="Até quando" value={date} onChange={setDate} min={addDays(todayISO(), 1)} clearable />
        </div>
        {left > 0 && months > 0 && <p className="text-[13px] text-[var(--text-secondary)]">São <b className="font-semibold text-[var(--text-primary)] tabular-nums">{formatBRL(left / months)}</b> por mês durante {months} {months === 1 ? "mês" : "meses"}.</p>}
      </form>
    </Modal>
  );
}

/** Guardar ou retirar. A meta é um registro à parte: não mexe no saldo das contas. */
export function ContributeModal({ goal, suggestion, onClose }: { goal: Goal; suggestion: number | null; onClose: () => void }) {
  const contribute = useContributeToGoal();
  const [mode, setMode] = useState<"in" | "out">("in");
  const [amount, setAmount] = useState<number | null>(null);
  const error = mode === "out" && amount && amount > goal.current_amount ? `Você guardou ${formatBRL(goal.current_amount)}.` : undefined;
  const ready = !!amount && amount > 0 && !error;
  const submit = () => { if (ready) contribute.mutate({ goal, amount: mode === "in" ? amount! : -amount! }, { onSuccess: onClose }); };

  return (
    <Modal title={goal.name} description={`${formatBRL(goal.current_amount)} guardados de ${formatBRL(goal.target_amount)}`} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={submit} disabled={!ready} loading={contribute.isPending}>{mode === "in" ? "Guardar" : "Retirar"}</Button></>}>
      <div className="flex flex-col gap-4">
        {goal.current_amount > 0 && <Segmented block ariaLabel="O que fazer" value={mode} onChange={setMode} options={[{ value: "in", label: "Guardar" }, { value: "out", label: "Retirar" }]} />}
        <MoneyField label="Valor" value={amount} onChange={setAmount} autoFocus onEnter={submit} error={error} hint="Só registra na meta. O saldo das contas não muda." />
        {mode === "in" && suggestion !== null && suggestion > 0 && !amount && (
          <button type="button" onClick={() => setAmount(Math.round(suggestion * 100) / 100)} className="self-start h-8 px-3 rounded-full border border-[var(--border)] text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]">Usar {formatBRL(suggestion)}, a parte deste mês</button>
        )}
      </div>
    </Modal>
  );
}
