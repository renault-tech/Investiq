import asyncio
import random
import uuid

from fastapi import APIRouter, Depends, Response, Cookie, Request
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.database import get_db
from src.account import service as account
from src.shared.email import send_password_reset_email, send_verification_email
from src.auth import service, two_factor
from src.auth.schemas import (
    RegisterRequest,
    LoginRequest,
    TokenResponse,
    LoginResponse,
    TwoFactorLoginRequest,
    TwoFactorSetupResponse,
    TwoFactorCode,
    TwoFactorDisableRequest,
    RecoveryCodesResponse,
    PasswordConfirmation,
    DeleteAccountRequest,
    VerifyEmailRequest,
    UserResponse,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    SessionResponse,
    RevokeOtherSessionsResponse,
    UpdateProfileRequest,
    ChangePasswordRequest,
)
from src.auth.dependencies import get_current_user
from src.auth.models import User
from src.shared.limiter import limiter, client_ip

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "refresh_token"
COOKIE_MAX_AGE = 30 * 24 * 3600  # 30 days


def _user(user: User) -> UserResponse:
    return UserResponse(
        id=str(user.id),
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_verified=user.is_verified,
        plan=user.plan,
        two_factor_enabled=user.totp_enabled_at is not None,
        recovery_codes_left=two_factor.recovery_codes_left(user.recovery_codes),
        can_verify_email=settings.can_email_customers,
    )


def _set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        httponly=True,
        samesite=settings.cookie_samesite,
        max_age=COOKIE_MAX_AGE,
        secure=settings.is_https_deploy,
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(REFRESH_COOKIE, secure=settings.is_https_deploy, samesite=settings.cookie_samesite)


@router.post("/register", response_model=UserResponse, status_code=201)
@limiter.limit("10/hour")
async def register(request: Request, body: RegisterRequest, db: AsyncSession = Depends(get_db)):
    user = await service.register_user(body.email, body.password, body.full_name, db)
    if settings.can_email_customers:
        await send_verification_email(user.email, service.email_verification_url(user))
    return _user(user)


@router.post("/login", response_model=LoginResponse)
@limiter.limit("10/minute")
async def login(request: Request, body: LoginRequest, response: Response, db: AsyncSession = Depends(get_db)):
    access_token, second = await service.login_user(
        body.email, body.password, db,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    if access_token is None:
        return LoginResponse(two_factor_ticket=second)
    _set_refresh_cookie(response, second)
    return LoginResponse(access_token=access_token)


@router.post("/login/2fa", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login_second_factor(
    request: Request, body: TwoFactorLoginRequest, response: Response, db: AsyncSession = Depends(get_db)
):
    access_token, refresh_token = await service.login_second_factor(
        body.ticket, body.code, db,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    _set_refresh_cookie(response, refresh_token)
    return TokenResponse(access_token=access_token)


@router.post("/2fa/setup", response_model=TwoFactorSetupResponse)
@limiter.limit("10/minute")
async def start_two_factor(
    request: Request, body: PasswordConfirmation,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    return await service.start_two_factor(current_user.id, body.password, db)


@router.post("/2fa/enable", response_model=RecoveryCodesResponse)
@limiter.limit("10/minute")
async def enable_two_factor(
    request: Request, body: TwoFactorCode,
    current_user: User = Depends(get_current_user),
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    return RecoveryCodesResponse(recovery_codes=await service.enable_two_factor(current_user.id, body.code, refresh_token, db))


@router.post("/2fa/disable", status_code=204)
@limiter.limit("10/minute")
async def disable_two_factor(
    request: Request, body: TwoFactorDisableRequest,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    await service.disable_two_factor(current_user.id, body.password, body.code, db)


@router.post("/2fa/recovery-codes", response_model=RecoveryCodesResponse)
@limiter.limit("10/minute")
async def renew_recovery_codes(
    request: Request, body: TwoFactorCode,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    return RecoveryCodesResponse(recovery_codes=await service.renew_recovery_codes(current_user.id, body.code, db))


@router.post("/verify-email", status_code=204)
@limiter.limit("20/minute")
async def verify_email(request: Request, body: VerifyEmailRequest, db: AsyncSession = Depends(get_db)):
    await service.verify_email(body.token, db)


@router.post("/verify-email/resend", status_code=204)
@limiter.limit("3/hour")
async def resend_verification(request: Request, current_user: User = Depends(get_current_user)):
    if settings.can_email_customers and not current_user.is_verified:
        await send_verification_email(current_user.email, service.email_verification_url(current_user))


@router.post("/refresh", response_model=TokenResponse)
@limiter.limit("60/minute")
async def refresh(
    request: Request,
    response: Response,
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    from src.shared.exceptions import UnauthorizedError
    if not refresh_token:
        raise UnauthorizedError("No refresh token provided")
    new_access, new_refresh = await service.refresh_access_token(
        refresh_token, db,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    _set_refresh_cookie(response, new_refresh)
    return TokenResponse(access_token=new_access)


@router.post("/logout")
async def logout(
    response: Response,
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    await service.logout_user(refresh_token, db)
    _clear_refresh_cookie(response)
    return {"message": "Logged out"}


@router.post("/forgot-password")
@limiter.limit("5/minute")
async def forgot_password(
    request: Request,
    body: ForgotPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    raw_token = await service.create_password_reset_token(body.email, db)
    if raw_token:
        reset_url = f"{settings.cors_origin}/reset-password?token={raw_token}"
        await send_password_reset_email(body.email, reset_url)
    else:
        # Sem isto a resposta imediata contaria que a conta não existe.
        await asyncio.sleep(random.uniform(0.2, 0.6))
    return {"message": "If the email exists, a reset link has been sent"}


@router.post("/reset-password")
@limiter.limit("10/minute")
async def reset_password_endpoint(request: Request, body: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    await service.reset_password(body.token, body.new_password, db)
    return {"message": "Password reset successfully"}


@router.get("/me", response_model=UserResponse)
async def me(current_user: User = Depends(get_current_user)):
    return _user(current_user)


@router.get("/me/export")
@limiter.limit("6/hour")
async def export_my_data(request: Request, current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Tudo o que a plataforma guarda sobre a pessoa (LGPD, art. 18)."""
    content = await account.export_user_data(current_user, db)
    return Response(
        content=content, media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="meus-dados-investiq.json"'},
    )


@router.post("/me/delete", status_code=204)
@limiter.limit("10/hour")
async def delete_my_account(
    request: Request, body: DeleteAccountRequest, response: Response,
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    await service.confirm_identity(current_user.id, body.password, body.code, db)
    await account.delete_user_data(current_user.id, db)
    _clear_refresh_cookie(response)


@router.patch("/me", response_model=UserResponse)
async def update_me(
    body: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user = await service.update_profile(current_user.id, body.full_name, db)
    return _user(user)


@router.post("/change-password")
@limiter.limit("10/minute")
async def change_password(
    request: Request,
    body: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    await service.change_password(
        current_user.id, body.current_password, body.new_password, db,
        current_raw_refresh_token=refresh_token,
    )
    return {"message": "Senha alterada com sucesso"}


@router.get("/sessions", response_model=list[SessionResponse])
async def list_sessions(
    current_user: User = Depends(get_current_user),
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    """Active sessions (devices) for the current user, most recent first."""
    return await service.list_sessions(current_user.id, refresh_token, db)


@router.delete("/sessions/{session_id}", status_code=204)
async def revoke_session(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Sign out a specific device/session (including — deliberately — the current one)."""
    await service.revoke_session(current_user.id, session_id, db)


@router.post("/sessions/revoke-others", response_model=RevokeOtherSessionsResponse)
async def revoke_other_sessions(
    current_user: User = Depends(get_current_user),
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: AsyncSession = Depends(get_db),
):
    """Sign out every other device, keeping only the session making this request."""
    count = await service.revoke_other_sessions(current_user.id, refresh_token, db)
    return RevokeOtherSessionsResponse(revoked_count=count)
