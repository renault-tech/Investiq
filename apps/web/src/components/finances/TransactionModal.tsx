"use client";

import { useRef, useState } from "react";
import { FinanceTransaction, UpdateTransactionInput, listTransactions } from "@/lib/finance-api";
import { useCategories, useCreateCategory, useCreateTransaction, useUpdateTransaction } from "@/hooks/useFinance";
import { usePurchasePreview } from "@/hooks/useCards";
import { Sheet } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Input } from "@/components/ui/Input";
import { MoneyField } from "@/components/ui/MoneyField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { WalletSelect, accountOf, cardOf } from "./WalletSelect";
import { addDays, addMonths, formatDay, monthLabel, todayISO } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { seriesRole } from "@/lib/transactions";
import { FREQUENCY_LABELS, Frequency, buildRecurrence, parseRecurrence } from "@/lib/recurrence";
import type { ComposerPreset } from "@/store/useUIStore";

type TxnType = "expense" | "income" | "transfer";
type Repeat = "once" | "split" | "series";

interface TransactionModalProps {
  editing?: FinanceTransaction;
  preset?: ComposerPreset;
  onClose: () => void;
}

const LAST_WALLET_KEY = "investiq-last-wallet";
const readLastWallet = () => {
  try { return window.localStorage.getItem(LAST_WALLET_KEY) ?? ""; } catch { return ""; }
};

function initialWallet(editing?: FinanceTransaction, preset?: ComposerPreset): string {
  if (editing) return editing.credit_card_id ? `card:${editing.credit_card_id}` : editing.bank_account_id ? `acc:${editing.bank_account_id}` : "";
  if (preset?.cardId) return `card:${preset.cardId}`;
  if (preset?.accountId) return `acc:${preset.accountId}`;
  return readLastWallet();
}

/** Lançar ou editar. Uma data e um "já paguei" bastam: vencimento futuro é um
 *  lançamento com data futura ainda não pago. No cartão, quem diz quando se
 *  paga é a fatura, e o formulário mostra em qual a compra entra. */
export function TransactionModal({ editing, preset, onClose }: TransactionModalProps) {
  const today = todayISO();
  const { data: categories = [] } = useCategories();
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const createCategory = useCreateCategory();

  const [type, setType] = useState<TxnType>(editing?.transaction_type ?? preset?.type ?? "expense");
  const [amount, setAmount] = useState<number | null>(editing?.amount ?? preset?.amount ?? null);
  const [description, setDescription] = useState(editing?.description ?? preset?.description ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [showNotes, setShowNotes] = useState(!!editing?.notes);
  const [categoryId, setCategoryId] = useState(editing?.category_id ?? "");
  const [wallet, setWallet] = useState(() => initialWallet(editing, preset));
  const [toWallet, setToWallet] = useState(editing?.to_bank_account_id ? `acc:${editing.to_bank_account_id}` : "");

  // No cartão a data que se conhece é a da compra; fora dele, a do vencimento.
  const initialDate = editing ? (editing.credit_card_id ? editing.transaction_date : editing.due_date).slice(0, 10) : preset?.date ?? today;
  const [date, setDate] = useState(initialDate);
  const [paid, setPaid] = useState(editing ? editing.is_paid : initialDate <= today);
  const paidTouched = useRef(false);

  const initialSeries = parseRecurrence(editing?.recurrence_rule);
  const role = editing ? seriesRole(editing) : "single";
  const isOccurrence = role === "occurrence";
  const isTemplate = role === "series";
  const [repeat, setRepeat] = useState<Repeat>(initialSeries && !isOccurrence ? "series" : "once");
  const [frequency, setFrequency] = useState<Frequency>(initialSeries?.frequency ?? "MONTHLY");
  const [until, setUntil] = useState(initialSeries?.until ?? "");
  const [installments, setInstallments] = useState("2");
  const [amountIs, setAmountIs] = useState<"total" | "each">("total");
  const [errors, setErrors] = useState<{ amount?: string; wallet?: string; to?: string; installments?: string }>({});
  const amountRef = useRef<HTMLInputElement>(null);

  const isTransfer = type === "transfer";
  const cardId = type === "expense" ? cardOf(wallet) : null;
  const count = repeat === "split" ? Math.min(120, Math.max(1, Math.floor(Number(installments)) || 1)) : 1;
  const total = amount === null ? null : amountIs === "each" && repeat === "split" ? amount * count : amount;
  const { data: preview } = usePurchasePreview(cardId, date);
  const pending = create.isPending || update.isPending;

  const changeType = (next: TxnType) => {
    if (next === type) return;
    setType(next);
    setCategoryId("");
    setErrors({});
    if (next !== "expense") {
      if (cardOf(wallet)) setWallet("");
      if (repeat === "split") setRepeat("once");
    }
    if (next === "transfer") setRepeat("once");
  };

  const changeDate = (next: string) => {
    setDate(next);
    if (!paidTouched.current && !editing) setPaid(next <= today);
  };

  /** Mesmo nome de um lançamento anterior: repete a categoria dele. */
  const suggestCategory = async () => {
    const name = description.trim();
    if (editing || isTransfer || categoryId || name.length < 3) return;
    try {
      const { items } = await listTransactions({ search: name, transaction_type: type, per_page: 10 });
      const same = items.find((t) => t.category_id && t.description?.trim().toLowerCase() === name.toLowerCase());
      if (same?.category_id) setCategoryId((current) => current || (same.category_id as string));
    } catch {
      // Sugestão é conveniência: sem rede, a pessoa escolhe a categoria.
    }
  };

  const validate = () => {
    const next: typeof errors = {};
    if (!amount || amount <= 0) next.amount = "Informe o valor.";
    if (isTransfer) {
      if (!accountOf(wallet)) next.wallet = "De qual conta sai?";
      if (!accountOf(toWallet)) next.to = "Para qual conta vai?";
    }
    if (repeat === "split" && count < 2) next.installments = "Informe 2 ou mais.";
    setErrors(next);
    if (next.amount) amountRef.current?.focus();
    return Object.keys(next).length === 0;
  };

  const save = async (then: "close" | "again", scope: "one" | "future" = "one") => {
    if (!validate() || pending) return;
    const noon = `${date}T12:00:00Z`;
    const rule = repeat === "series" ? buildRecurrence({ frequency, until: until || null }) : null;
    const text = description.trim();
    try {
      if (editing) {
        const input: UpdateTransactionInput = {
          transaction_type: type,
          amount: amount as number,
          description: text || null,
          notes: notes.trim() || null,
          category_id: isTransfer ? null : categoryId || null,
        };
        // Conta e cartão se excluem: o servidor limpa um quando recebe o outro.
        if (cardId) input.credit_card_id = cardId;
        else {
          input.bank_account_id = accountOf(wallet);
          if (editing.credit_card_id) input.credit_card_id = null;
        }
        if (isTransfer) input.to_bank_account_id = accountOf(toWallet);
        if (date !== initialDate) {
          input.transaction_date = noon;
          if (!cardId) input.due_date = noon;
        }
        if (!isOccurrence && !editing.installment_total && rule !== (initialSeries ? buildRecurrence(initialSeries) : null)) {
          input.recurrence_rule = rule;
        }
        if (!cardId && repeat !== "series" && paid !== editing.is_paid) input.is_paid = paid;
        await update.mutateAsync({ id: editing.id, input, scope });
      } else {
        await create.mutateAsync({
          transaction_type: type,
          amount: Math.round((total as number) * 100) / 100,
          description: text || undefined,
          notes: notes.trim() || undefined,
          category_id: isTransfer ? undefined : categoryId || undefined,
          bank_account_id: accountOf(wallet) ?? undefined,
          to_bank_account_id: isTransfer ? accountOf(toWallet) ?? undefined : undefined,
          credit_card_id: cardId ?? undefined,
          transaction_date: noon,
          recurrence_rule: rule ?? undefined,
          installments: count > 1 ? count : undefined,
          is_paid: cardId || repeat === "series" ? undefined : paid,
        });
        if (type !== "transfer") {
          try { window.localStorage.setItem(LAST_WALLET_KEY, wallet); } catch { /* armazenamento bloqueado */ }
        }
      }
    } catch {
      return; // o aviso já mostrou o motivo; o formulário fica como está
    }
    if (then === "close") return onClose();
    setAmount(null);
    setDescription("");
    setNotes("");
    setShowNotes(false);
    setCategoryId("");
    setRepeat("once");
    amountRef.current?.focus();
  };

  const categoryOptions = [
    { value: "", label: "Sem categoria" },
    ...categories.filter((c) => c.category_type === type && (c.is_active || c.id === categoryId))
      .map((c) => ({ value: c.id, label: c.name, color: c.color })),
  ];

  const each = total !== null && count > 1 ? Math.floor((total / count) * 100) / 100 : null;
  const purchaseNote = preview && cardId && (count > 1
    ? `De ${monthLabel(preview.month)} a ${monthLabel(addMonths(preview.month, count - 1))}. A primeira parcela vence em ${formatDay(preview.due_date)}.`
    : `Entra na fatura de ${monthLabel(preview.month)}, que vence em ${formatDay(preview.due_date)}.`);

  const title = !editing ? "Nova transação" : isOccurrence ? "Editar este mês" : "Editar transação";

  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        isOccurrence ? (
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" disabled={pending} onClick={() => save("close", "future")}>Salvar este e os próximos</Button>
            <Button type="button" loading={pending} onClick={() => save("close")}>Salvar só este mês</Button>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            {!editing && (
              <Button type="button" variant="ghost" className="mr-auto -ml-3" disabled={pending} onClick={() => save("again")}>Criar outra em seguida</Button>
            )}
            <Button type="submit" form="transaction-form" loading={pending}>Salvar</Button>
          </div>
        )
      }
    >
      <form id="transaction-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!isOccurrence) void save("close"); }} className="flex flex-col gap-4 pt-1">
        {!editing?.installment_total && (
          <Segmented
            block
            size="md"
            ariaLabel="Tipo de lançamento"
            value={type}
            onChange={changeType}
            options={[
              { value: "expense", label: "Despesa" },
              { value: "income", label: "Receita" },
              { value: "transfer", label: "Transferência" },
            ]}
          />
        )}

        <MoneyField
          ref={amountRef}
          size="xl"
          label={<span className="sr-only">Valor (R$)</span>}
          value={amount}
          onChange={(v) => { setAmount(v); if (v) setErrors((e) => ({ ...e, amount: undefined })); }}
          error={errors.amount}
          tone={type === "income" ? "var(--accent)" : undefined}
          autoFocus={!editing}
        />

        <Input
          label="Descrição"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={suggestCategory}
          maxLength={255}
          placeholder={type === "income" ? "Salário, venda, reembolso" : isTransfer ? "Opcional" : "Mercado, aluguel, farmácia"}
        />

        {isTransfer ? (
          <>
            <WalletSelect label="Sai de" value={wallet} onChange={setWallet} exclude={toWallet || undefined} error={errors.wallet} />
            <WalletSelect label="Vai para" value={toWallet} onChange={setToWallet} exclude={wallet || undefined} error={errors.to} />
          </>
        ) : (
          <>
            <WalletSelect
              label={type === "income" ? "Entra em" : "Pago com"}
              value={wallet}
              onChange={setWallet}
              cards={type === "expense"}
              noneLabel="Sem conta definida"
            />
            <Select
              label="Categoria"
              value={categoryId}
              onChange={setCategoryId}
              options={categoryOptions}
              onCreate={(name) => createCategory.mutate({ name, category_type: type as "expense" | "income" }, { onSuccess: (c) => setCategoryId(c.id) })}
            />
          </>
        )}

        <div>
          <DateField label={cardId ? "Data da compra" : "Data"} value={date} onChange={changeDate} hint={count === 1 && repeat !== "series" ? purchaseNote : undefined} />
          {!editing && (
            <div className="flex gap-1.5 mt-2">
              {([["Hoje", today], ["Ontem", addDays(today, -1)]] as const).map(([label, value]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => changeDate(value)}
                  aria-pressed={date === value}
                  className={`h-8 px-3 rounded-full text-[12.5px] border transition-colors ${date === value ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--glow)]" : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {!isTransfer && !isOccurrence && !editing?.installment_total && (
          <div className="flex flex-col gap-3">
            <Segmented
              block
              ariaLabel="Repetição"
              value={repeat}
              onChange={setRepeat}
              options={[
                { value: "once" as const, label: "Uma vez" },
                ...(!editing && type === "expense" ? [{ value: "split" as const, label: "Parcelado" }] : []),
                { value: "series" as const, label: "Recorrente" },
              ]}
            />

            {repeat === "split" && (
              <>
                <div className="grid grid-cols-[96px_1fr] gap-3 items-end">
                  <Input
                    label="Parcelas"
                    value={installments}
                    onChange={(e) => setInstallments(e.target.value.replace(/\D/g, "").slice(0, 3))}
                    inputMode="numeric"
                    className="tabular-nums"
                  />
                  <Segmented
                    block
                    size="md"
                    ariaLabel="O valor informado é"
                    value={amountIs}
                    onChange={setAmountIs}
                    options={[{ value: "total", label: "Valor total" }, { value: "each", label: "Por parcela" }]}
                  />
                </div>
                {errors.installments && <p role="alert" className="-mt-1.5 text-[12px] text-[var(--danger)]">{errors.installments}</p>}
                {each !== null && (
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    <span className="tabular-nums font-medium text-[var(--text-primary)]">{count}x de {formatBRL(each)}</span>
                    {amountIs === "each" && <span className="tabular-nums">, total de {formatBRL(total as number)}</span>}
                    {purchaseNote ? `. ${purchaseNote}` : `, uma por mês a partir de ${formatDay(date)}.`}
                  </p>
                )}
              </>
            )}

            {repeat === "series" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Select
                    label="Repete"
                    value={frequency}
                    onChange={(v) => setFrequency(v as Frequency)}
                    options={(Object.keys(FREQUENCY_LABELS) as Frequency[]).map((value) => ({ value, label: FREQUENCY_LABELS[value] }))}
                  />
                  <DateField label="Até" value={until} onChange={setUntil} min={date} clearable placeholder="Sem fim" />
                </div>
                <p className="text-[12.5px] text-[var(--text-muted)]">
                  {isTemplate
                    ? "A alteração vale para todos os meses desta série."
                    : cardId ? "Entra sozinha na fatura de cada mês." : "Aparece sozinho em cada período; você só confirma quando acontecer."}
                </p>
              </>
            )}
          </div>
        )}

        {!cardId && repeat !== "series" && (
          <Switch
            checked={paid}
            onChange={(v) => { paidTouched.current = true; setPaid(v); }}
            label={type === "income" ? "Já recebi" : isTransfer ? "Já transferi" : count > 1 ? "Já paguei a primeira parcela" : "Já paguei"}
            hint={paid ? undefined : date < today ? "Fica como vencido até você marcar." : `Fica pendente; lembramos perto de ${formatDay(date)}.`}
          />
        )}

        {showNotes ? (
          <div>
            <label htmlFor="txn-notes" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">Observação</label>
            <textarea id="txn-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="field py-2.5 resize-y" />
          </div>
        ) : (
          <button type="button" onClick={() => setShowNotes(true)} className="self-start h-8 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            Adicionar observação
          </button>
        )}
      </form>
    </Sheet>
  );
}
