from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, EmailStr, Field, SecretStr, StringConstraints

from app.models import Role


def _check_password(value: SecretStr) -> SecretStr:
    if len(value.get_secret_value().strip()) < 10:
        msg = "Use at least 10 characters."
        raise ValueError(msg)
    return value


type Email = Annotated[EmailStr, Field(max_length=254)]
type NewPassword = Annotated[SecretStr, Field(max_length=128), AfterValidator(_check_password)]
type DisplayName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]


class SignupRequest(BaseModel):
    email: Email
    password: NewPassword
    display_name: DisplayName


class LoginRequest(BaseModel):
    email: Email
    password: Annotated[SecretStr, Field(max_length=128)]
    admin: bool = Field(default=False, description="Refuse accounts that may not open the admin")


class ForgotPasswordRequest(BaseModel):
    email: Email


class ResetPasswordRequest(BaseModel):
    token: Annotated[str, Field(min_length=20, max_length=200)]
    password: NewPassword


class UserOut(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    email: str
    display_name: str
    role: Role


class ProfileUpdate(BaseModel):
    display_name: DisplayName


class RoleUpdate(BaseModel):
    role: Role


class AccessToken(BaseModel):
    """Keep it in memory only. The refresh token is in an httpOnly cookie."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105 - a scheme name
    expires_in: int
    user: UserOut
