/** Marca no navegador de que alguém já entrou aqui. O cookie da sessão é da
 *  API, em outro domínio, e o site não consegue vê-lo: sem isto a página
 *  inicial mostrava a apresentação para quem já é cliente. Não dá acesso a
 *  nada; se a sessão venceu, a tela seguinte pede a senha. */
const KEY = "investiq:entrou";

export function rememberSession(active: boolean) {
  try {
    if (active) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Navegação privada pode recusar a gravação; só se perde o atalho.
  }
}

export function hasSessionHint(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Para onde ir depois de entrar. Só caminhos do próprio site: `//outro.com`
 *  e `/\outro.com` também são endereços externos para o navegador. */
export function safeNext(raw: string | null | undefined): string {
  return raw && /^\/[a-z0-9]/i.test(raw) && !/^\/(login|register)/.test(raw) ? raw : "/overview";
}
