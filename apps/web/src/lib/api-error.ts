/** Mensagem legível de um erro da API. `detail` pode ser texto, `{message}` ou,
 *  num 422 de validação do FastAPI, uma lista de `{loc, msg}`. Entregar esses
 *  objetos direto ao toast faria o React tentar renderizá-los e derrubar a tela. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "message" in detail) {
    const { message } = detail as { message: unknown };
    if (typeof message === "string") return message;
  }
  if (Array.isArray(detail) && detail[0] && typeof detail[0] === "object" && "msg" in detail[0]) {
    return String((detail[0] as { msg: unknown }).msg).replace(/^Value error, /, "");
  }
  return fallback;
}
