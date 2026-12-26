"""Sign up, log in, refresh, log out and password reset."""

import hmac
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from http import HTTPStatus
from uuid import UUID

import structlog
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import Settings
from app.core.errors import AppError, ConflictError, ForbiddenError, UnauthorizedError
from app.db.session import Sessions
from app.models import AppConfig, PasswordResetToken, Role, Session, User, UserStatus
from app.services.app_config import get_config
from app.services.mail import Mailer
from app.services.users import end_sessions

RESET_MINUTES = 30
INVITE_DAYS = 3
# Two tabs can refresh at the same moment. The second one keeps the cookie of the first.
REFRESH_GRACE = timedelta(seconds=10)

log = structlog.stdlib.get_logger("app.auth")


class EmailTakenError(ConflictError):
    code = "email_taken"


class InvalidCredentialsError(UnauthorizedError):
    code = "invalid_credentials"


class AccountBlockedError(ForbiddenError):
    code = "account_blocked"


class NotAdminError(ForbiddenError):
    code = "not_admin"


class SignupsClosedError(ForbiddenError):
    code = "signups_closed"


class MaintenanceError(AppError):
    status = HTTPStatus.SERVICE_UNAVAILABLE
    code = "maintenance"


class SessionEndedError(UnauthorizedError):
    code = "session_ended"


class InvalidResetTokenError(AppError):
    code = "invalid_reset_token"


@dataclass(frozen=True)
class Login:
    user: User
    access_token: str
    # None means: keep the cookie you have.
    refresh_token: str | None


class AuthService:
    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._session = session
        self._settings = settings

    async def _start_session(self, user: User, user_agent: str | None) -> Login:
        secret = security.new_secret()
        now = datetime.now(UTC)
        session = Session(
            user_id=user.id,
            token_hash=security.digest(secret),
            expires_at=now + timedelta(days=self._settings.refresh_token_days),
            user_agent=(user_agent or "")[:300] or None,
        )
        user.last_login_at = now
        self._session.add(session)
        await self._session.commit()
        access = security.create_access_token(self._settings, user.id, session.id)
        return Login(user, access, f"{session.id}.{secret}")

    async def signup(
        self, email: str, password: str, display_name: str, user_agent: str | None
    ) -> Login:
        config = await get_config(self._session)
        if not config.allow_signups or config.maintenance_mode:
            raise SignupsClosedError("New accounts cannot be created at the moment.")
        user = User(
            email=email,
            password_hash=await security.hash_password(password),
            display_name=display_name,
            role=Role.user,
        )
        self._session.add(user)
        try:
            await self._session.flush()
        except IntegrityError as error:
            await self._session.rollback()
            raise EmailTakenError("An account with this email already exists.") from error
        return await self._start_session(user, user_agent)

    async def login(
        self, email: str, password: str, user_agent: str | None, *, admin: bool = False
    ) -> Login:
        user = await self._session.scalar(select(User).where(User.email == email))
        if not await security.verify_password(user.password_hash if user else None, password):
            raise InvalidCredentialsError("Email or password is incorrect.")
        assert user is not None  # noqa: S101 - verify_password is false without a user
        if user.status is UserStatus.blocked:
            raise AccountBlockedError("This account is blocked.")
        # Only after the password, so strangers cannot find out who is an admin.
        if admin and not user.role.includes(Role.viewer):
            raise NotAdminError("This account is not an admin. Use the normal login.")
        if security.needs_rehash(user.password_hash):
            user.password_hash = await security.hash_password(password)
        return await self._start_session(user, user_agent)

    async def _find_session(self, token: str) -> tuple[Session, str]:
        session_id, _, secret = token.partition(".")
        try:
            wanted = UUID(session_id)
        except ValueError as error:
            raise SessionEndedError("Please log in again.") from error
        # Locked, so two refreshes at once cannot both rotate the token.
        session = await self._session.scalar(
            select(Session).where(Session.id == wanted).with_for_update()
        )
        if session is None:
            raise SessionEndedError("Please log in again.")
        return session, security.digest(secret)

    async def refresh(self, token: str) -> Login:
        session, digest = await self._find_session(token)
        now = datetime.now(UTC)
        if session.revoked_at or session.expires_at <= now:
            raise SessionEndedError("Please log in again.")

        user = await self._session.get_one(User, session.user_id)
        if user.status is UserStatus.blocked:
            raise AccountBlockedError("This account is blocked.")

        new_token: str | None = None
        current = hmac.compare_digest(digest, session.token_hash)
        # Nobody has used the current token yet, or this one would not be the previous one any more.
        # So the answer with the current token got lost on the way.
        previous = hmac.compare_digest(digest, session.previous_token_hash or "")
        if current or previous:
            just_now = session.rotated_at and now - session.rotated_at < REFRESH_GRACE
            if current or not just_now:
                secret = security.new_secret()
                # The token just used stays valid until the new one is used. If the current one had
                # arrived after all, its owner is refused next time, and the session ends.
                session.previous_token_hash = digest
                session.token_hash = security.digest(secret)
                session.rotated_at = now
                session.expires_at = now + timedelta(days=self._settings.refresh_token_days)
                new_token = f"{session.id}.{secret}"
        else:
            # An old token came back: somebody has a copy. End the session for both sides.
            session.revoked_at = now
            session.revoke_reason = "token_reuse"
            await self._session.commit()
            log.warning("refresh_token_reuse", session_id=str(session.id))
            raise SessionEndedError("Please log in again.")

        await self._session.commit()
        access = security.create_access_token(self._settings, user.id, session.id)
        return Login(user, access, new_token)

    async def logout(self, token: str | None) -> None:
        """Always succeeds: whoever asks to be logged out is logged out."""
        if not token:
            return
        try:
            session, digest = await self._find_session(token)
        except SessionEndedError:
            return
        known = {session.token_hash, session.previous_token_hash}
        if digest in known and session.revoked_at is None:
            session.revoked_at = datetime.now(UTC)
            session.revoke_reason = "logout"
        await self._session.commit()

    async def authenticate(self, access_token: str) -> User:
        """Check the session too, so logout, blocking and role changes work immediately."""
        ids = security.read_access_token(self._settings, access_token)
        if ids is None:
            raise UnauthorizedError("Please log in.")
        user_id, session_id = ids
        paused = select(AppConfig.maintenance_mode).limit(1).scalar_subquery()
        found = await self._session.execute(
            select(User, paused)
            .join(Session, Session.user_id == User.id)
            .where(
                User.id == user_id,
                User.status == UserStatus.active,
                Session.id == session_id,
                Session.revoked_at.is_(None),
                Session.expires_at > datetime.now(UTC),
            )
        )
        row = found.one_or_none()
        if row is None:
            raise SessionEndedError("Please log in again.")
        user, maintenance = row
        if maintenance and not user.role.includes(Role.viewer):
            raise MaintenanceError("We are working on the app. Please come back soon.")
        return user

    async def reset_password(self, token: str, password: str) -> None:
        now = datetime.now(UTC)
        password_hash = await security.hash_password(password)
        # One statement marks it used, so two requests cannot both succeed.
        user_id = await self._session.scalar(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.token_hash == security.digest(token),
                PasswordResetToken.used_at.is_(None),
                PasswordResetToken.expires_at > now,
            )
            .values(used_at=now)
            .returning(PasswordResetToken.user_id)
        )
        if user_id is None:
            raise InvalidResetTokenError("This link has expired or was already used.")
        await self._session.execute(
            update(User).where(User.id == user_id).values(password_hash=password_hash)
        )
        await self._session.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user_id, PasswordResetToken.used_at.is_(None))
            .values(used_at=now)
        )
        await end_sessions(self._session, user_id, "password_reset")
        await self._session.commit()


async def send_reset_link(sessions: Sessions, mailer: Mailer, email: str) -> None:
    """Runs after the response, so its speed does not reveal whether the account exists."""
    try:
        token = await _new_link(sessions, email, timedelta(minutes=RESET_MINUTES))
        if token:
            await mailer.send_password_reset(await _app_name(sessions), email, token, RESET_MINUTES)
    except Exception:
        log.exception("password_reset_failed")


async def send_invite_link(sessions: Sessions, mailer: Mailer, email: str) -> None:
    try:
        token = await _new_link(sessions, email, timedelta(days=INVITE_DAYS))
        if token:
            await mailer.send_invite(await _app_name(sessions), email, token, INVITE_DAYS)
    except Exception:
        log.exception("invite_failed")


async def _app_name(sessions: Sessions) -> str:
    async with sessions() as session:
        return (await get_config(session)).app_name


async def _new_link(sessions: Sessions, email: str, valid_for: timedelta) -> str | None:
    async with sessions.begin() as session:
        user = await session.scalar(select(User).where(User.email == email))
        if user is None or user.status is UserStatus.blocked:
            return None
        token = security.new_secret()
        session.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=security.digest(token),
                expires_at=datetime.now(UTC) + valid_for,
            )
        )
    return token
