"""E-mails do sistema, pela Resend. Sem chave configurada vira uma linha de log:
quem chama já trata o envio como melhor esforço.
"""
import asyncio
import html
import logging

import resend

from src.config import settings

logger = logging.getLogger(__name__)


def _page(title: str, paragraphs: list[str], button: str, url: str, footer: str) -> str:
    body = "".join(f'<p style="margin:0 0 14px">{p}</p>' for p in paragraphs)
    return f"""<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f3f5f4;padding:32px 16px">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;
font:15px/1.6 -apple-system,'Segoe UI',Roboto,sans-serif;color:#15201c">
<p style="margin:0 0 24px;font-weight:700;letter-spacing:-.02em">InvestIQ</p>
<h1 style="margin:0 0 14px;font-size:21px;letter-spacing:-.02em">{title}</h1>{body}
<p style="margin:26px 0"><a href="{html.escape(url, quote=True)}" style="display:inline-block;background:#0b7a55;color:#fff;
padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600">{button}</a></p>
<p style="margin:0;color:#5d6b66;font-size:13px">{footer}</p></div></body></html>"""


def _send(to_email: str, subject: str, content: str) -> None:
    if not settings.RESEND_API_KEY:
        logger.warning("RESEND_API_KEY not configured, skipping email: %s", subject)
        return
    resend.api_key = settings.RESEND_API_KEY
    try:
        resend.Emails.send({"from": settings.EMAIL_FROM, "to": [to_email], "subject": subject, "html": content})
    except Exception:
        # A falha não chega à tela: diria se a conta existe.
        logger.exception("Failed to send email: %s", subject)


async def send_password_reset_email(to_email: str, reset_url: str) -> None:
    await asyncio.to_thread(_send, to_email, "Redefinir sua senha do InvestIQ", _page(
        "Redefinir a senha",
        ["Recebemos um pedido para trocar a senha da sua conta. Use o botão abaixo na próxima hora."],
        "Criar nova senha", reset_url,
        "Se não foi você, ignore este e-mail. Sua senha continua a mesma.",
    ))


async def send_verification_email(to_email: str, url: str) -> None:
    await asyncio.to_thread(_send, to_email, "Confirme seu e-mail no InvestIQ", _page(
        "Confirme seu e-mail",
        ["Assim conseguimos devolver o acesso se você esquecer a senha."],
        "Confirmar e-mail", url,
        "O botão vale por três dias. Se você não criou esta conta, ignore este e-mail.",
    ))
