"""Shared slowapi rate-limiter instance."""
import os

from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request

from src.config import settings


def client_ip(request: Request) -> str:
    """IP real de quem chamou.

    Atrás da Vercel, `request.client.host` é o IP do proxy — todo mundo
    dividia o mesmo balde de rate limit (um usuário ativo bloqueava os
    outros, e um atacante nunca era distinguido). A Vercel sobrescreve
    `x-real-ip`/`x-forwarded-for` com o IP verdadeiro, então lá o cabeçalho é
    confiável. Fora dela (Docker, local) o cabeçalho é controlado pelo
    cliente e seria um jeito trivial de burlar o limite — por isso só é lido
    quando o deploy declara que está atrás de um proxy confiável.
    """
    if os.environ.get("VERCEL") or settings.TRUST_PROXY_HEADERS:
        real_ip = request.headers.get("x-real-ip")
        if real_ip:
            return real_ip.strip()
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return get_remote_address(request)


def _storage_uri() -> str:
    """Contadores no Redis quando ele existe: em serverless cada instância
    tem a própria memória, então um limite "10/minuto" em memória vira
    "10/minuto por instância" — na prática, sem limite. `rediss://` (TLS,
    Upstash) e `redis://` são aceitos como estão pelo pacote `limits`."""
    url = settings.REDIS_URL.strip()
    return url if url.startswith(("redis://", "rediss://")) else "memory://"


limiter = Limiter(
    key_func=client_ip,
    storage_uri=_storage_uri(),
    # Redis fora do ar não pode derrubar o login: cai para contagem em memória.
    in_memory_fallback_enabled=True,
    swallow_errors=True,
)
