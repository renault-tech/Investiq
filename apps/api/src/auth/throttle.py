"""Trava por conta. O limite por IP não segura quem tenta senhas de muitos
endereços ao mesmo tempo; este conta as falhas da conta, venham de onde vierem.
"""
import hashlib
import logging

import redis.asyncio as aioredis

from src.config import settings
from src.shared.exceptions import InvestIQException

logger = logging.getLogger(__name__)

WINDOW = 15 * 60
MAX_FAILURES = 10


class TooManyAttempts(InvestIQException):
    def __init__(self):
        super().__init__(429, "auth.too_many_attempts", "Muitas tentativas. Espere 15 minutos e tente de novo.")


def _key(kind: str, subject: str) -> str:
    return f"auth:fail:{kind}:{hashlib.sha256(subject.lower().encode()).hexdigest()}"


async def _run(command):
    """Redis fora do ar não pode impedir ninguém de entrar."""
    if not settings.RATE_LIMIT_ENABLED:
        return None
    client = None
    try:
        client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
        return await command(client)
    except Exception as exc:
        logger.warning("Login throttle unavailable: %s", type(exc).__name__)
        return None
    finally:
        if client is not None:
            await client.aclose()


async def check(kind: str, subject: str) -> None:
    count = await _run(lambda r: r.get(_key(kind, subject)))
    if count is not None and int(count) >= MAX_FAILURES:
        raise TooManyAttempts()


async def failed(kind: str, subject: str) -> None:
    async def command(r):
        key = _key(kind, subject)
        if await r.incr(key) == 1:
            await r.expire(key, WINDOW)
    await _run(command)


async def clear(kind: str, subject: str) -> None:
    await _run(lambda r: r.delete(_key(kind, subject)))
