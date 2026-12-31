import base64
import hashlib
import hmac
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone


from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import case, func, select

from src.auth.models import User, RefreshToken, PasswordResetToken, UserSettings
from src.auth import throttle, two_factor
from src.auth.jwt import create_access_token, create_ticket, read_ticket
from src.config import settings
from src.shared.encryption import decrypt, encrypt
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


async def user_by_email(email: str, db: AsyncSession) -> User | None:
    """Sem diferenciar maiúsculas: o teclado do celular escreve "Ana@..." e a
    pessoa via "senha incorreta". Se houver contas antigas que só diferem na
    caixa, vale a escrita exata."""
    typed = email.strip()
    return (await db.execute(
        select(User)
        .where(func.lower(User.email) == typed.lower())
        .order_by(case((User.email == typed, 0), else_=1), User.created_at)
        .limit(1)
    )).scalar_one_or_none()


async def register_user(
    email: str,
    password: str,
    full_name: str | None,
    db: AsyncSession,
) -> User:
    if await user_by_email(email, db):
        raise ValidationError("Já existe uma conta com este e-mail.")

    user = User(
        id=uuid.uuid4(),
        email=email.strip().lower(),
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


_BAD_LOGIN = "E-mail ou senha incorretos."


async def login_user(
    email: str,
    password: str,
    db: AsyncSession,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[str | None, str]:
    """(token de acesso, token de renovação) ou (None, bilhete) quando ainda
    falta o código do autenticador."""
    await throttle.check("password", email)
    user = await user_by_email(email, db)

    # Mesma mensagem e (com o _DUMMY_HASH) o mesmo tempo para conta que não
    # existe, senha errada e conta desativada: a resposta não diz qual foi.
    valid = verify_password(password, user.hashed_password if user and user.hashed_password else _DUMMY_HASH)
    if not user or not valid or not user.is_active:
        logger.info("Login failed for user_id=%s", user.id if user else None)
        await throttle.failed("password", email)
        raise UnauthorizedError(_BAD_LOGIN)
    await throttle.clear("password", email)

    if user.totp_enabled_at:
        return None, create_ticket(user.id, "2fa", 5, pw=_password_mark(user))
    return await _open_session(user, db, user_agent, ip_address)


def _password_mark(user: User) -> str:
    """Muda quando a senha muda: invalida bilhetes emitidos antes da troca."""
    return hash_token(user.hashed_password or "")[:16]


async def _open_session(user: User, db: AsyncSession, user_agent: str | None, ip_address: str | None) -> tuple[str, str]:
    raw_refresh = secrets.token_urlsafe(64)
    db.add(RefreshToken(
        id=uuid.uuid4(),
        user_id=user.id,
        token_hash=hash_token(raw_refresh),
        device_info=parse_device_label(user_agent),
        ip_address=ip_address,
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    ))
    await db.commit()
    return create_access_token(str(user.id), user.email, user.role), raw_refresh


async def login_second_factor(
    ticket: str, code: str, db: AsyncSession, user_agent: str | None = None, ip_address: str | None = None
) -> tuple[str, str]:
    claims = read_ticket(ticket, "2fa")
    user = await _locked_user(claims["sub"], db) if claims else None
    if not user or not user.is_active or not user.totp_enabled_at or claims.get("pw") != _password_mark(user):
        raise UnauthorizedError("O tempo acabou. Entre de novo com a senha.")
    await _require_code(user, code, db)
    return await _open_session(user, db, user_agent, ip_address)


async def _locked_user(user_id, db: AsyncSession) -> User | None:
    """Com trava: dois pedidos juntos não podem gastar o mesmo código."""
    return (await db.execute(
        select(User).where(User.id == user_id).with_for_update().execution_options(populate_existing=True)
    )).scalar_one_or_none()


async def _require_code(user: User, code: str, db: AsyncSession) -> None:
    """Aceita o código do aplicativo ou um de recuperação, e o consome."""
    await throttle.check("code", str(user.id))
    step = two_factor.matching_step(decrypt(user.totp_secret), code, user.totp_last_step)
    if step is not None:
        user.totp_last_step = step
    else:
        remaining = two_factor.spend_recovery_code(user.recovery_codes, code) if user.totp_enabled_at else None
        if remaining is None:
            await throttle.failed("code", str(user.id))
            raise ValidationError("Código incorreto ou já usado.")
        user.recovery_codes = remaining
    await throttle.clear("code", str(user.id))


async def _require_password(user: User, password: str) -> None:
    # 422, não 401: o front trata 401 como sessão expirada e tentaria renovar
    # o token em vez de mostrar o erro no formulário.
    await throttle.check("password", user.email)
    if not user.hashed_password or not verify_password(password, user.hashed_password):
        await throttle.failed("password", user.email)
        raise ValidationError("Senha incorreta.")


async def start_two_factor(user_id: uuid.UUID, password: str, db: AsyncSession) -> dict:
    user = await _locked_user(user_id, db)
    await _require_password(user, password)
    if user.totp_enabled_at:
        raise ValidationError("A verificação em duas etapas já está ligada.")
    secret = two_factor.new_secret()
    user.totp_secret = encrypt(secret)
    user.totp_last_step = None
    await db.commit()
    return {"secret": secret, "otpauth_uri": two_factor.otpauth_uri(secret, user.email)}


async def enable_two_factor(user_id: uuid.UUID, code: str, raw_refresh_token: str | None, db: AsyncSession) -> list[str]:
    user = await _locked_user(user_id, db)
    if user.totp_enabled_at or not user.totp_secret:
        raise ValidationError("Comece de novo a configuração.")
    await _require_code(user, code, db)
    codes, user.recovery_codes = two_factor.new_recovery_codes()
    user.totp_enabled_at = datetime.now(timezone.utc)
    # Uma sessão aberta antes, talvez por outra pessoa, não passou pelo código.
    await _revoke_all_sessions(user.id, db, keep_token_hash=hash_token(raw_refresh_token) if raw_refresh_token else None)
    await db.commit()
    return codes


async def disable_two_factor(user_id: uuid.UUID, password: str, code: str, db: AsyncSession) -> None:
    user = await _locked_user(user_id, db)
    if not user.totp_enabled_at:
        return
    await _require_password(user, password)
    await _require_code(user, code, db)
    user.totp_secret = user.totp_enabled_at = user.totp_last_step = user.recovery_codes = None
    await db.commit()


async def renew_recovery_codes(user_id: uuid.UUID, code: str, db: AsyncSession) -> list[str]:
    user = await _locked_user(user_id, db)
    if not user.totp_enabled_at:
        raise ValidationError("A verificação em duas etapas está desligada.")
    await _require_code(user, code, db)
    codes, user.recovery_codes = two_factor.new_recovery_codes()
    await db.commit()
    return codes


async def confirm_identity(user_id: uuid.UUID, password: str, code: str | None, db: AsyncSession) -> User:
    """Senha e, se ligada, a segunda etapa. Para o que não tem volta."""
    user = await _locked_user(user_id, db)
    await _require_password(user, password)
    if user.totp_enabled_at:
        await _require_code(user, code or "", db)
    return user


def email_verification_url(user: User) -> str:
    token = create_ticket(user.id, "verify-email", 3 * 24 * 60, email=user.email)
    return f"{settings.cors_origin}/verify-email?token={token}"


async def verify_email(token: str, db: AsyncSession) -> None:
    claims = read_ticket(token, "verify-email")
    user = await _locked_user(claims["sub"], db) if claims else None
    # O endereço vai no bilhete: trocar o e-mail depois não herda a confirmação.
    if user is None or user.email != claims["email"]:
        raise ValidationError("Este link venceu. Peça outro em Configurações.")
    user.is_verified = True
    await db.commit()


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
    user = await user_by_email(email, db)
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
        raise ValidationError("Este link venceu ou já foi usado. Peça outro.")
    user_result = await db.execute(select(User).where(User.id == prt.user_id))
    user = user_result.scalar_one_or_none()
    if not user:
        raise ValidationError("Conta não encontrada.")
    user.hashed_password = hash_password(new_password)
    await throttle.clear("password", user.email)
    # Abrir o link prova que o e-mail é da pessoa.
    user.is_verified = True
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
    await _require_password(user, current_password)
    user.hashed_password = hash_password(new_password)
    # Os outros dispositivos saem (quem trocou a senha por suspeita de acesso
    # indevido espera exatamente isso); este continua logado.
    keep = hash_token(current_raw_refresh_token) if current_raw_refresh_token else None
    await _revoke_all_sessions(user_id, db, keep_token_hash=keep)
    await db.commit()
