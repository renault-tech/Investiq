/** O que falta para a senha servir, ou null. Comprimento é o que mais protege;
 *  exigir símbolo só produz "Senha@123". */
const COMMON = ["12345678", "123456789", "1234567890", "password", "qwertyui", "senha123", "11111111", "iloveyou", "investiq", "brasil123"];

export function passwordProblem(password: string, email = ""): string | null {
  if (password.length < 8) return "Use pelo menos 8 caracteres.";
  const lower = password.toLowerCase();
  if (COMMON.includes(lower) || /^(.)\1+$/.test(password)) return "Essa é uma das primeiras que alguém tentaria. Escolha outra.";
  const name = email.split("@")[0].toLowerCase();
  if (name.length >= 4 && lower.includes(name)) return "Não use o seu e-mail na senha.";
  return null;
}
