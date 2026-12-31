"""Verificação em duas etapas por aplicativo autenticador (TOTP, RFC 6238).

Só biblioteca padrão: são vinte linhas de HMAC, e o pacote da API na Vercel já
está perto do limite de tamanho.
"""
import base64
import hashlib
import hmac
import json
import secrets
import struct
import time
from urllib.parse import quote, urlencode

PERIOD = 30
DIGITS = 6
ISSUER = "InvestIQ"
# Sem 0/O e 1/I/L: o código é lido de um papel.
_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
RECOVERY_CODES = 10


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode()


def otpauth_uri(secret: str, email: str) -> str:
    query = urlencode({"secret": secret, "issuer": ISSUER, "digits": DIGITS, "period": PERIOD})
    return f"otpauth://totp/{quote(f'{ISSUER}:{email}')}?{query}"


def code_at(secret: str, step: int) -> str:
    digest = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    number = struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF
    return str(number % 10 ** DIGITS).zfill(DIGITS)


def matching_step(secret: str, code: str, last_step: int | None, now: float | None = None) -> int | None:
    """Passo de 30 s em que o código vale, com um de folga para cada lado (relógio
    do celular fora de hora). Um passo já usado não volta: código visto por cima
    do ombro não serve de novo."""
    digits = "".join(c for c in code if c.isdigit())
    if len(digits) != DIGITS:
        return None
    current = int((time.time() if now is None else now) // PERIOD)
    for step in (current, current - 1, current + 1):
        if (last_step is None or step > last_step) and hmac.compare_digest(code_at(secret, step), digits):
            return step
    return None


def _normalize(code: str) -> str:
    return "".join(c for c in code.upper() if c.isalnum())


def _hash(code: str) -> str:
    return hashlib.sha256(_normalize(code).encode()).hexdigest()


def new_recovery_codes() -> tuple[list[str], str]:
    """(códigos para mostrar uma única vez, JSON com os hashes para guardar)."""
    raw = ["".join(secrets.choice(_ALPHABET) for _ in range(10)) for _ in range(RECOVERY_CODES)]
    return [f"{c[:5]}-{c[5:]}" for c in raw], json.dumps([_hash(c) for c in raw])


def spend_recovery_code(stored: str | None, code: str) -> str | None:
    """JSON sem o código usado, ou None quando ele não vale."""
    hashes = json.loads(stored or "[]")
    wanted = _hash(code)
    return json.dumps([h for h in hashes if h != wanted]) if wanted in hashes else None


def recovery_codes_left(stored: str | None) -> int:
    return len(json.loads(stored or "[]"))
