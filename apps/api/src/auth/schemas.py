import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    full_name: str | None = Field(default=None, max_length=200)


class LoginRequest(BaseModel):
    email: EmailStr
    # Teto generoso: sem ele um corpo de vários MB ia direto para o bcrypt.
    password: str = Field(max_length=256)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class LoginResponse(BaseModel):
    """Com verificação em duas etapas não há token ainda: volta um bilhete de
    cinco minutos para trocar, junto com o código, em /auth/login/2fa."""
    access_token: str | None = None
    token_type: str = "bearer"
    two_factor_ticket: str | None = None


class TwoFactorLoginRequest(BaseModel):
    ticket: str = Field(max_length=2048)
    code: str = Field(min_length=6, max_length=20)


class PasswordConfirmation(BaseModel):
    password: str = Field(max_length=256)


class TwoFactorSetupResponse(BaseModel):
    secret: str
    otpauth_uri: str


class TwoFactorCode(BaseModel):
    code: str = Field(min_length=6, max_length=20)


class TwoFactorDisableRequest(PasswordConfirmation, TwoFactorCode):
    pass


class RecoveryCodesResponse(BaseModel):
    recovery_codes: list[str]


class DeleteAccountRequest(PasswordConfirmation):
    code: str | None = Field(default=None, max_length=20)


class VerifyEmailRequest(BaseModel):
    token: str = Field(max_length=2048)


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str | None
    role: str
    is_verified: bool
    plan: str
    two_factor_enabled: bool = False
    recovery_codes_left: int = 0
    # Falso quando o servidor não consegue escrever para clientes: aí a tela
    # não pede uma confirmação que nunca vai chegar.
    can_verify_email: bool = False


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(max_length=256)
    new_password: str = Field(min_length=8, max_length=72)


class UpdateProfileRequest(BaseModel):
    full_name: str | None = Field(default=None, max_length=200)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(max_length=256)
    new_password: str = Field(min_length=8, max_length=72)


class SessionResponse(BaseModel):
    id: uuid.UUID
    device_info: Optional[str]
    ip_address: Optional[str]
    created_at: datetime
    expires_at: datetime
    is_current: bool


class RevokeOtherSessionsResponse(BaseModel):
    revoked_count: int
