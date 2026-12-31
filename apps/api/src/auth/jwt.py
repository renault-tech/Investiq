import logging
from datetime import datetime, timedelta, timezone
from jose import jwt, JWTError
from src.config import settings

logger = logging.getLogger(__name__)

ALGORITHM = "RS256"


def create_access_token(
    user_id: str,
    email: str,
    role: str,
    expire_minutes: int | None = None,
) -> str:
    minutes = expire_minutes if expire_minutes is not None else settings.ACCESS_TOKEN_EXPIRE_MINUTES
    expire = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    payload = {
        "sub": str(user_id),
        "email": email,
        "role": role,
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, settings.get_jwt_private(), algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, settings.get_jwt_public(), algorithms=[ALGORITHM])
        if payload.get("purpose"):
            # Bilhete de uma etapa (segundo fator, confirmação de e-mail),
            # assinado com a mesma chave: não abre a API.
            raise JWTError("ticket used as access token")
        return payload
    except JWTError as e:
        # Token expirado é rotina (o front renova) — debug, não print em stdout.
        logger.debug("JWT rejected: %s", e)
        raise ValueError("Invalid token") from e
    except Exception as e:
        logger.warning("Unexpected JWT decode error: %s", type(e).__name__)
        raise ValueError("Invalid token") from e


def create_ticket(user_id: str, purpose: str, minutes: int, **claims) -> str:
    """Token curto que só serve para a etapa `purpose`."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    payload = {**claims, "sub": str(user_id), "purpose": purpose, "exp": expire}
    return jwt.encode(payload, settings.get_jwt_private(), algorithm=ALGORITHM)


def read_ticket(token: str, purpose: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.get_jwt_public(), algorithms=[ALGORITHM])
    except Exception:
        return None
    return payload if payload.get("purpose") == purpose else None
