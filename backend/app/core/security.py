"""Password hashing, access tokens and one-time secrets."""

import asyncio
import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError

from app.core.config import Settings

_ALGORITHM = "HS256"
_AUDIENCE = "lowtide-api"
_hasher = PasswordHasher()  # Argon2id with the library's recommended cost
# Each hash uses 64 MB, so many logins at once must wait their turn.
_slots = asyncio.Semaphore(4)
# Checked when an email is unknown, so both cases take equally long.
_UNKNOWN_USER_HASH = _hasher.hash(secrets.token_urlsafe(16))


async def hash_password(password: str) -> str:
    async with _slots:
        return await asyncio.to_thread(_hasher.hash, password)


def _verify(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except Argon2Error, InvalidHashError:
        return False


async def verify_password(password_hash: str | None, password: str) -> bool:
    async with _slots:
        matches = await asyncio.to_thread(_verify, password_hash or _UNKNOWN_USER_HASH, password)
    return matches and password_hash is not None


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


def new_secret() -> str:
    return secrets.token_urlsafe(32)


def digest(value: str) -> str:
    """Enough for long random secrets, which cannot be guessed. Never use it for passwords."""
    return hashlib.sha256(value.encode()).hexdigest()


def create_access_token(settings: Settings, user_id: UUID, session_id: UUID) -> str:
    now = datetime.now(UTC)
    claims = {
        "sub": str(user_id),
        "sid": str(session_id),
        "aud": _AUDIENCE,
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_minutes),
    }
    return jwt.encode(claims, settings.auth_secret.get_secret_value(), algorithm=_ALGORITHM)


def read_access_token(settings: Settings, token: str) -> tuple[UUID, UUID] | None:
    """Return the user and session IDs, or None if the token is invalid or expired."""
    try:
        claims = jwt.decode(
            token,
            settings.auth_secret.get_secret_value(),
            algorithms=[_ALGORITHM],
            audience=_AUDIENCE,
            options={"require": ["exp", "sub", "sid", "aud"]},
        )
        return UUID(claims["sub"]), UUID(claims["sid"])
    except jwt.PyJWTError, ValueError:
        return None
