"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { apiErrorMessage } from "@/lib/api-error";
import { changePassword } from "@/lib/auth-api";
import { passwordProblem } from "@/lib/password";
import { useUserStore } from "@/store/useUserStore";

export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const email = useUserStore((s) => s.user?.email ?? "");
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string }>({});
  const [saving, setSaving] = useState(false);

  async function submit() {
    const problem = passwordProblem(next, email);
    if (problem) return setErrors({ next: problem });
    setSaving(true);
    try {
      await changePassword(current, next);
      queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
      toast.success("Senha trocada. Os outros aparelhos saíram da conta.");
      onClose();
    } catch (err) {
      setErrors({ current: apiErrorMessage(err, "Não foi possível trocar agora. Tente de novo.") });
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Trocar senha"
      description="Os outros aparelhos vão precisar entrar de novo."
      onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="trocar-senha" loading={saving} disabled={!current || !next}>Trocar senha</Button>
      </>}
    >
      <form id="trocar-senha" onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex flex-col gap-4">
        <PasswordInput label="Senha atual" autoComplete="current-password" autoFocus value={current} error={errors.current}
          onChange={(e) => { setCurrent(e.target.value); setErrors({}); }} />
        <PasswordInput label="Nova senha" autoComplete="new-password" maxLength={72} value={next} error={errors.next}
          hint="Pelo menos 8 caracteres. Uma frase curta funciona bem."
          onChange={(e) => { setNext(e.target.value); setErrors({}); }} />
      </form>
    </Modal>
  );
}
