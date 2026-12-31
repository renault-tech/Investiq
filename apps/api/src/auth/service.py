import base64
import hashlib
import hmac
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone


from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from src.auth.models import User, RefreshToken, PasswordResetToken, UserSettings
from src.auth.jwt import create_access_token
from src.config import settings
from src.shared.exceptions import ValidationError, UnauthorizedError, NotFoundError

import bcrypt

logger = logging.getLogger(__name__)

# Precomputed dummy hash so verify_password always runs a real bcrypt
# comparison even when the account doesn't exist — keeping login's response
# time (and error message) identical for "no such account" and "wrong
# password" so neither the timing nor the message can be used to enumerate
# registered emails.
_DUMMY_HASH = bcrypt.hashpw(b"dummy-password-for-timing", bcrypt.gensalt()).decode("utf-8")


def _bcrypt_bytes(password: str) -> bytes:
    """bcrypt só enxerga os primeiros 72 BYTES. O limite do formulário é em
    caracteres, e uma senha de 72 caracteres com acento passa de 72 bytes — o
    bcrypt 5 responde com ValueError (erro 500 no cadastro) onde as versões
    antigas truncavam em silêncio. Truncar aqui mantém os hashes já gravados
    válidos e o comportamento igual nos dois sentidos (hash e verificação)."""
    return password.encode('utf-8')[:72]


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(_bcrypt_bytes(password), salt).decode('utf-8')


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(_bcrypt_bytes(plain), hashed.encode('utf-8'))
    except Exception:
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def parse_device_label(user_agent: str | None) -> str:
    """Best-effort "Browser on OS" label from a User-Agent string.

    Not a real UA parser (no dependency added just for this) — just enough
    heuristic to make the sessions list human-readable. Falls back to a
    generic label rather than guessing wrong.
    """
    if not user_agent:
        return "Dispositivo desconhecido"
    ua = user_agent.lower()

    if "edg/" in ua:
        browser = "Edge"
    elif "opr/" in ua or "opera" in ua:
        browser = "Opera"
    elif "chrome/" in ua and "chromium" not in ua:
        browser = "Chrome"
    elif "firefox/" in ua:
        browser = "Firefox"
    elif "safari/" in ua and "chrome/" not in ua:
        browser = "Safari"
    else:
        browser = "Navegador"

    if "iphone" in ua or "ipad" in ua:
        os_name = "iOS"
    elif "android" in ua:
        os_name = "Android"
    elif "mac os" in ua or "macintosh" in ua:
        os_name = "macOS"
    elif "windows" in ua:
        os_name = "Windows"
    elif "linux" in ua:
        os_name = "Linux"
    else:
        os_name = "dispositivo desconhecido"

    return f"{browser} em {os_name}"


async def register_user(
    email: str,
    password: str,
    full_name: str | None,
    db: AsyncSession,
) -> User:
    result = await db.execute(select(User).where(User.email == email))
    if result.scalar_one_or_none():
        raise ValidationError("Email already registered")

    user = User(
        id=uuid.uuid4(),
        email=email,
        hashed_password=hash_password(password),
        full_name=full_name,
        role="user",
    )
    db.add(user)
    user_settings = UserSettings(user_id=user.id)
    db.add(user_settings)
    await db.commit()
    await db.refresh(user)
    return user


async def login_user(
    email: str,
    password: str,
    db: AsyncSession,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[str, str]:
    """Returns (access_token, raw_refresh_token)."""
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()

    # Same generic message and (via _DUMMY_HASH) same rough timing whether
    # the account doesn't exist, the password is wrong, or it's disabled —
    # none of those should be distinguishable from the response.
    if not user:
        verify_password(password, _DUMMY_HASH)
        logger.info("Login failed: no account for this email")
        raise UnauthorizedError("Invalid email or password")

    if not verify_password(password, user.hashed_password):
        logger.info("Login failed: wrong password for user_id=%s", user.id)
        raise UnauthorizedError("Invalid email or password")

    if not user.is_active:
        logger.info("Login failed: disabled account user_id=%s", user.id)
        raise UnauthorizedError("Invalid email or password")

    access_token = create_access_token(str(user.id), user.email, user.role)
    raw_refresh = secrets.token_urlsafe(64)
    rt = RefreshToken(
        id=uuid.uuid4(),
        user_id=user.id,
        token_hash=hash_token(raw_refresh),
        device_info=parse_device_label(user_agent),
        ip_address=ip_address,
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(rt)
    await db.commit()
    return access_token, raw_refresh


async def refresh_access_token(
    raw_refresh_token: str,
    db: AsyncSession,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[str, str]:
    """Rotate refresh token. Returns (new_access_token, new_raw_refresh_token).

    The new row gets a fresh device_info/ip_address read from the request
    doing the refreshing — same device in practice, but this keeps the
    sessions list accurate if a session is ever refreshed from a different
    network/browser than it started on.
    """
    now = datetime.now(timezone.utc)
    rt = await _refresh_token_row(raw_refresh_token, db, lock=True)
    if rt is None or _aware(rt.expires_at) <= now:
        raise UnauthorizedError("Invalid or expired refresh token")
    new_raw = _next_refresh_token(raw_refresh_token)
    if rt.revoked_at is not None:
        new_raw = await _replay_rotation(rt, new_raw, now, db)

    user = (await db.execute(select(User).where(User.id == rt.user_id))).scalar_one_or_none()
    if not user or not user.is_active:
        raise UnauthorizedError("User not found or disabled")

    if rt.revoked_at is None:
        rt.revoked_at = now
        db.add(RefreshToken(
            id=uuid.uuid4(),
            user_id=user.id,
            token_hash=hash_token(new_raw),
            device_info=parse_device_label(user_agent),
            ip_address=ip_address,
            expires_at=now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        ))
    await db.commit()
    return create_access_token(str(user.id), user.email, user.role), new_raw


# Recarregar a página no meio da renovação perde a resposta com o cookie novo,
# e duas abas podem renovar juntas: nos dois casos o MESMO token chega de novo
# logo depois de girado. Dentro desta janela ele recebe o mesmo sucessor.
_REUSE_GRACE = timedelta(seconds=60)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _next_refresh_token(raw: str) -> str:
    """Sucessor calculado a partir do token atual e de um segredo do servidor.
    Repetir o pedido chega ao mesmo valor sem precisar guardar o token, e a
    linha do sucessor diz se o antigo foi girado ou encerrado (saiu, trocou a
    senha, sessão removida): só o girado tem sucessor."""
    digest = hmac.new(settings.JWT_PRIVATE_KEY.encode(), b"refresh:" + raw.encode(), hashlib.sha512).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


async def _refresh_token_row(raw: str, db: AsyncSession, *, lock: bool = False) -> RefreshToken | None:
    query = select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw))
    return (await db.execute(query.with_for_update() if lock else query)).scalar_one_or_none()


async def _replay_rotation(old: RefreshToken, next_raw: str, now: datetime, db: AsyncSession) -> str:
    """Token já revogado reapresentado. Devolve o sucessor ainda ativo quando é
    só uma repetição. Bem depois da rotação, alguém guardou uma cópia: não dá
    para saber quem é o dono, então todas as sessões caem e a pessoa entra de
    novo com a senha."""
    successor = await _refresh_token_row(next_raw, db)
    if successor is None:
        raise UnauthorizedError("Invalid or expired refresh token")
    if now - _aware(old.revoked_at) > _REUSE_GRACE:
        logger.warning("Refresh token reuse detected for user_id=%s, revoking all sessions", old.user_id)
        await _revoke_all_sessions(old.user_id, db)
        await db.commit()
        raise UnauthorizedError("Invalid or expired refresh token")
    while successor is not None and successor.revoked_at is not None:
        next_raw = _next_refresh_token(next_raw)
        successor = await _refresh_token_row(next_raw, db)
    if successor is None:
        raise UnauthorizedError("Invalid or expired refresh token")
    return next_raw


async def _revoke_all_sessions(
    user_id: uuid.UUID, db: AsyncSession, keep_token_hash: str | None = None
) -> int:
    query = select(RefreshToken).where(
        RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None)
    )
    if keep_token_hash:
        query = query.where(RefreshToken.token_hash != keep_token_hash)
    sessions = (await db.execute(query)).scalars().all()
    now = datetime.now(timezone.utc)
    for rt in sessions:
        rt.revoked_at = now
    return len(sessions)


async def logout_user(raw_refresh_token: str | None, db: AsyncSession) -> None:
    """Revoke the refresh token server-side, not just the client-side cookie.

    Previously logout only cleared the cookie — the token itself stayed
    valid in the DB until natural expiry, so a captured cookie kept working
    after the user "logged out". Silent no-op if there's no cookie or it's
    already invalid, matching this module's logout being idempotent.
    """
    if not raw_refresh_token:
        return
    token_hash = hash_token(raw_refresh_token)
    result = await db.execute(
        select(RefreshToken).where(
            RefreshToken.token_hash == token_hash,
            RefreshToken.revoked_at.is_(None),
        )
    )
    rt = result.scalar_one_or_none()
    if rt:
        rt.revoked_at = datetime.now(timezone.utc)
        await db.commit()


async def list_sessions(
    user_id: uuid.UUID, current_raw_refresh_token: str | None, db: AsyncSession
) -> list[dict]:
    """Active (non-revoked, non-expired) sessions, most recent first."""
    current_hash = hash_token(current_raw_refresh_token) if current_raw_refresh_token else None
    result = await db.execute(
        select(RefreshToken)
        .where(
            RefreshToken.user_id == user_id,
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > datetime.now(timezone.utc),
        )
        .order_by(RefreshToken.created_at.desc())
    )
    return [
        {
            "id": rt.id,
            "device_info": rt.device_info,
            "ip_address": rt.ip_address,
            "created_at": rt.created_at,
            "expires_at": rt.expires_at,
            "is_current": rt.token_hash == current_hash,
        }
        for rt in result.scalars().all()
    ]


async def revoke_session(user_id: uuid.UUID, session_id: uuid.UUID, db: AsyncSession) -> None:
    result = await db.execute(
        select(RefreshToken).where(
            RefreshToken.id == session_id,
            RefreshToken.user_id == user_id,
            RefreshToken.revoked_at.is_(None),
        )
    )
    rt = result.scalar_one_or_none()
    if not rt:
        raise NotFoundError("Sessão")
    rt.revoked_at = datetime.now(timezone.utc)
    await db.commit()


async def revoke_other_sessions(
    user_id: uuid.UUID, current_raw_refresh_token: str | None, db: AsyncSession
) -> int:
    """Revoke every active session except the one making this request. Returns the count revoked."""
    current_hash = hash_token(current_raw_refresh_token) if current_raw_refresh_token else None
    query = select(RefreshToken).where(
        RefreshToken.user_id == user_id,
        RefreshToken.revoked_at.is_(None),
        RefreshToken.expires_at > datetime.now(timezone.utc),
    )
    if current_hash:
        query = query.where(RefreshToken.token_hash != current_hash)
    result = await db.execute(query)
    sessions = result.scalars().all()
    now = datetime.now(timezone.utc)
    for rt in sessions:
        rt.revoked_at = now
    await db.commit()
    return len(sessions)


async def create_password_reset_token(email: str, db: AsyncSession) -> str | None:
    """Returns raw reset token if user exists, None if not (silent for security)."""
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if not user:
        return None
    raw_token = secrets.token_urlsafe(32)
    prt = PasswordResetToken(
        id=uuid.uuid4(),
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
    )
    db.add(prt)
    await db.commit()
    return raw_token


async def reset_password(raw_token: str, new_password: str, db: AsyncSession) -> None:
    token_hash = hash_token(raw_token)
    result = await db.execute(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > datetime.now(timezone.utc),
        )
    )
    prt = result.scalar_one_or_none()
    if not prt:
        raise ValidationError("Invalid or expired reset token")
    user_result = await db.execute(select(User).where(User.id == prt.user_id))
    user = user_result.scalar_one_or_none()
    if not user:
        raise ValidationError("User not found")
    user.hashed_password = hash_password(new_password)
    now = datetime.now(timezone.utc)
    prt.used_at = now
    # Quem redefine a senha normalmente o faz porque perdeu o controle da
    # conta: toda sessão aberta cai, e outros links de redefinição ainda
    # válidos (pedidos antes deste) deixam de servir.
    await _revoke_all_sessions(user.id, db)
    others = await db.execute(
        select(PasswordResetToken).where(
            PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None)
        )
    )
    for other in others.scalars().all():
        other.used_at = now
    await db.commit()


async def update_profile(user_id: uuid.UUID, full_name: str | None, db: AsyncSession) -> User:
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise NotFoundError("User not found")
    user.full_name = full_name
    await db.commit()
    await db.refresh(user)
    return user


async def change_password(
    user_id: uuid.UUID, current_password: str, new_password: str, db: AsyncSession,
    current_raw_refresh_token: str | None = None,
) -> None:
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise NotFoundError("User not found")
    if not user.hashed_password or not verify_password(current_password, user.hashed_password):
        # 422, não 401: o front trata 401 como "sessão expirou" e tentaria
        # renovar o token em vez de mostrar o erro no formulário.
        raise ValidationError("Senha atual incorreta")
    user.hashed_password = hash_password(new_password)
    # Os outros dispositivos saem (quem trocou a senha por suspeita de acesso
    # indevido espera exatamente isso); este continua logado.
    keep = hash_token(current_raw_refresh_token) if current_raw_refresh_token else None
    await _revoke_all_sessions(user_id, db, keep_token_hash=keep)
    await db.commit()
