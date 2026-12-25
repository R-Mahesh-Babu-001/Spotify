"""Accounts, seen by the team: what they listen to, their devices, and what may be done to them."""

import secrets
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import ColumnElement, Row, func, or_, select, tuple_, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core import security
from app.core.errors import AppError, ConflictError, NotFoundError
from app.core.pagination import decode_cursor, encode_cursor, fetch_page
from app.models import (
    AppSession,
    AuditEntry,
    Notification,
    PlayEvent,
    Playlist,
    PlaylistSong,
    Role,
    Session,
    Song,
    User,
    UserStatus,
)
from app.schemas.admin import (
    Invite,
    LoginDevice,
    MessageIn,
    TeamMember,
    UserDetails,
    UserFilter,
    UserPlay,
    UserPlaylist,
    UserRow,
    UserState,
    UserVisit,
)
from app.services import audit
from app.services.presenter import Presenter
from app.services.reports import midnight, per_day, top_songs
from app.services.songs import WITH_DETAILS

NEW_FOR = timedelta(days=7)
INACTIVE_AFTER = timedelta(days=30)


class LastOwnerError(ConflictError):
    code = "last_owner"


class ProtectedAccountError(AppError):
    code = "protected_account"


async def _find(session: AsyncSession, user_id: UUID) -> User:
    user = await session.get(User, user_id, populate_existing=True, with_for_update=True)
    if user is None:
        raise NotFoundError("This user does not exist.")
    return user


def _record(
    session: AsyncSession, actor: User, action: str, user: User, **details: str | None
) -> None:
    audit.record(
        session,
        actor,
        action,
        target_type="user",
        target_id=user.id,
        target_name=user.display_name,
        details=dict(details) or None,
    )


async def end_sessions(session: AsyncSession, user_id: UUID, reason: str) -> None:
    await session.execute(
        update(Session)
        .where(Session.user_id == user_id, Session.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC), revoke_reason=reason)
    )


async def change_role(session: AsyncSession, actor: User, user_id: UUID, role: Role) -> User:
    # Locking all owners stops two owners from demoting each other at the same moment.
    # A blocked owner can't log in, so somebody else must be left.
    owners = (
        await session.scalars(
            select(User.id)
            .where(User.role == Role.owner, User.status == UserStatus.active)
            .order_by(User.id)
            .with_for_update()
        )
    ).all()
    user = await _find(session, user_id)
    if role is Role.owner and user.role is not role and user.status is UserStatus.blocked:
        raise ConflictError("This account is blocked. Unblock it first.")
    if role is not Role.owner and list(owners) == [user.id]:
        raise LastOwnerError("Lowtide needs at least one owner. Choose another owner first.")
    if user.role is not role:
        _record(session, actor, "user.role_changed", user, **{"from": user.role, "to": role})
        user.role = role
    await session.commit()
    return user


async def rename(session: AsyncSession, user: User, display_name: str) -> User:
    user.display_name = display_name
    await session.commit()
    return user


async def _unprotected(session: AsyncSession, actor: User, user_id: UUID) -> User:
    user = await _find(session, user_id)
    if user.id == actor.id:
        raise ProtectedAccountError("You cannot do this to your own account.")
    if user.role is Role.owner:
        raise ProtectedAccountError("Owners are protected. Change their role first.")
    return user


async def set_status(session: AsyncSession, actor: User, user_id: UUID, status: UserStatus) -> None:
    """A blocked user is logged out everywhere at once."""
    user = await _unprotected(session, actor, user_id)
    if user.status is not status:
        user.status = status
        blocked = status is UserStatus.blocked
        if blocked:
            await end_sessions(session, user.id, "blocked")
        _record(session, actor, "user.blocked" if blocked else "user.unblocked", user)
    await session.commit()


async def delete_user(session: AsyncSession, actor: User, user_id: UUID) -> None:
    """With their playlists, likes, plays and visits. This cannot be undone."""
    user = await _unprotected(session, actor, user_id)
    _record(session, actor, "user.deleted", user)
    await session.delete(user)
    await session.commit()


async def note_password_reset(session: AsyncSession, actor: User, user_id: UUID) -> str:
    """Returns the address. The link goes only there, never to the admin."""
    user = await _find(session, user_id)
    if user.status is UserStatus.blocked:
        raise ConflictError("This account is blocked. Unblock it first.")
    _record(session, actor, "user.password_reset_sent", user)
    await session.commit()
    return user.email


async def send_message(session: AsyncSession, actor: User, user_id: UUID, body: MessageIn) -> None:
    user = await _find(session, user_id)
    session.add(
        Notification(user_id=user.id, title=body.title, body=body.body, created_by=actor.id)
    )
    _record(session, actor, "user.message_sent", user, title=body.title)
    await session.commit()


# Team


async def invite(session: AsyncSession, actor: User, body: Invite) -> str:
    """Returns the address that gets a link for choosing a password.

    Addresses are not confirmed at signup. So an account that already exists gets a new password
    too: only the person who can read the mail ends up with the role.
    """
    user = await session.scalar(select(User).where(User.email == body.email).with_for_update())
    unknown_password = await security.hash_password(secrets.token_urlsafe(32))
    if user and user.role is not Role.user:
        raise ConflictError("This person is already in the team. Change their role in the list.")
    if user and user.status is UserStatus.blocked:
        raise ConflictError("This account is blocked. Unblock it first.")
    if user is None:
        user = User(
            email=body.email,
            display_name=body.email.partition("@")[0][:80],
            password_hash=unknown_password,
        )
        session.add(user)
    user.password_hash, user.role = unknown_password, Role(body.role)
    await session.flush()
    await end_sessions(session, user.id, "invited")
    _record(session, actor, "user.invited", user, role=body.role)
    await session.commit()
    return user.email


async def team(session: AsyncSession) -> list[TeamMember]:
    users = await session.scalars(select(User).where(User.role != Role.user).order_by(User.id))
    members = [
        TeamMember(id=u.id, display_name=u.display_name, email=u.email, role=u.role) for u in users
    ]
    return sorted(members, key=lambda member: -member.role.rank)


async def audit_log(
    session: AsyncSession, cursor: str | None, limit: int
) -> tuple[Sequence[AuditEntry], str | None]:
    return await fetch_page(session, select(AuditEntry), AuditEntry.id, cursor=cursor, limit=limit)


# The list and the details


def _last_active() -> ColumnElement[datetime | None]:
    visit = select(func.max(AppSession.last_seen_at)).where(AppSession.user_id == User.id)
    play = select(func.max(PlayEvent.started_at)).where(PlayEvent.user_id == User.id)
    # greatest() ignores nulls.
    return func.greatest(visit.scalar_subquery(), play.scalar_subquery())


def _state(user: User, last_active: datetime | None, now: datetime) -> UserState:
    if user.status is UserStatus.blocked:
        return UserState.blocked
    if user.created_at > now - NEW_FOR:
        return UserState.new
    if last_active is None or last_active < now - INACTIVE_AFTER:
        return UserState.inactive
    return UserState.active


class UserDirectory:
    def __init__(self, session: AsyncSession, present: Presenter) -> None:
        self._session = session
        self._present = present

    async def page(
        self, chosen: UserFilter, search: str | None, cursor: str | None, limit: int
    ) -> tuple[list[UserRow], str | None]:
        now = datetime.now(UTC)
        last = _last_active()
        query = select(User, last)
        match chosen:
            case UserFilter.active_today:
                query = query.where(last >= midnight(now))
            case UserFilter.new:
                query = query.where(User.created_at > now - NEW_FOR)
            case UserFilter.inactive:
                query = query.where(
                    User.status == UserStatus.active,
                    User.created_at <= now - NEW_FOR,
                    func.coalesce(last, User.created_at) < now - INACTIVE_AFTER,
                )
            case UserFilter.blocked:
                query = query.where(User.status == UserStatus.blocked)
        if search and (words := search.strip()):
            query = query.where(
                or_(
                    User.display_name.icontains(words, autoescape=True),
                    User.email.icontains(words, autoescape=True),
                )
            )
        if cursor:
            query = query.where(User.id < decode_cursor(cursor))
        rows = (await self._session.execute(query.order_by(User.id.desc()).limit(limit + 1))).all()
        shown = rows[:limit]
        users = await self._rows(shown, now)
        return users, encode_cursor(shown[-1][0].id) if len(rows) > limit else None

    async def _rows(
        self, rows: Sequence[Row[User, datetime | None]], now: datetime
    ) -> list[UserRow]:
        totals = await self._session.execute(
            select(
                PlayEvent.user_id,
                func.count().filter(PlayEvent.counted),
                func.sum(PlayEvent.played_ms),
            )
            .where(PlayEvent.user_id.in_([user.id for user, _ in rows]))
            .group_by(PlayEvent.user_id)
        )
        listened = {user_id: (plays, int(ms)) for user_id, plays, ms in totals}
        return [
            UserRow(
                id=user.id,
                display_name=user.display_name,
                email=user.email,
                role=user.role,
                state=_state(user, last, now),
                created_at=user.created_at,
                last_active_at=last,
                songs_played=listened.get(user.id, (0, 0))[0],
                listening_ms=listened.get(user.id, (0, 0))[1],
            )
            for user, last in rows
        ]

    async def details(self, user_id: UUID) -> UserDetails:
        now = datetime.now(UTC)
        rows = (
            await self._session.execute(select(User, _last_active()).where(User.id == user_id))
        ).all()
        if not rows:
            raise NotFoundError("This user does not exist.")
        user = rows[0][0]
        visits, app_ms = (
            await self._session.execute(
                select(func.count(), func.coalesce(func.sum(AppSession.active_ms), 0)).where(
                    AppSession.user_id == user_id
                )
            )
        ).one()
        logins = await self._session.scalars(
            select(Session)
            .where(
                Session.user_id == user_id, Session.revoked_at.is_(None), Session.expires_at > now
            )
            .order_by(func.coalesce(Session.rotated_at, Session.created_at).desc())
            .limit(20)
        )
        playlists = await self._session.execute(
            select(Playlist, func.count(PlaylistSong.song_id))
            .outerjoin(PlaylistSong, PlaylistSong.playlist_id == Playlist.id)
            .where(Playlist.owner_id == user_id, ~Playlist.is_official)
            .group_by(Playlist.id)
            .order_by(Playlist.id.desc())
        )
        return UserDetails(
            **dict((await self._rows(rows, now))[0]),
            status=user.status,
            app_ms=int(app_ms),
            average_session_ms=int(app_ms) // visits if visits else 0,
            ms_per_day=await per_day(
                self._session,
                func.sum(AppSession.active_ms),
                AppSession.started_at,
                7,
                AppSession.user_id == user_id,
            ),
            devices=[
                LoginDevice(
                    name=device_name(login.user_agent),
                    since=login.created_at,
                    last_used_at=login.rotated_at or login.created_at,
                )
                for login in logins
            ],
            top_songs=await top_songs(
                self._session, self._present, 10, PlayEvent.user_id == user_id
            ),
            playlists=[
                UserPlaylist(
                    id=item.id, title=item.title, song_count=count, is_public=item.is_public
                )
                for item, count in playlists
            ],
        )

    async def plays(
        self, user_id: UUID, cursor: str | None, limit: int
    ) -> tuple[list[UserPlay], str | None]:
        # Not by ID: plays from an offline device arrive late.
        order = tuple_(PlayEvent.started_at, PlayEvent.id)
        query = select(PlayEvent).where(PlayEvent.user_id == user_id)
        if cursor:
            last = aliased(PlayEvent)
            query = query.where(
                order
                < select(last.started_at, last.id)
                .where(last.id == decode_cursor(cursor), last.user_id == user_id)
                .scalar_subquery()
            )
        rows = (
            await self._session.scalars(
                query.order_by(PlayEvent.started_at.desc(), PlayEvent.id.desc()).limit(limit + 1)
            )
        ).all()
        events = rows[:limit]
        following = encode_cursor(events[-1].id) if len(rows) > limit else None
        songs = await self._session.scalars(
            select(Song)
            .options(*WITH_DETAILS)
            .where(Song.id.in_({event.song_id for event in events}))
        )
        shown = {song.id: await self._present.song(song) for song in songs.all()}
        return [
            UserPlay(
                id=event.id,
                title=shown[event.song_id].title,
                artist=shown[event.song_id].artist.name,
                artwork=shown[event.song_id].artwork,
                started_at=event.started_at,
                played_ms=event.played_ms,
                completed=event.completed,
                skipped=event.skipped,
            )
            for event in events
        ], following

    async def visits(self, user_id: UUID, limit: int) -> list[UserVisit]:
        plays = (
            select(PlayEvent.app_session_id, func.count().label("plays"))
            .where(PlayEvent.user_id == user_id, PlayEvent.counted)
            .group_by(PlayEvent.app_session_id)
            .subquery()
        )
        rows = await self._session.execute(
            select(AppSession, func.coalesce(plays.c.plays, 0))
            .outerjoin(plays, plays.c.app_session_id == AppSession.id)
            .where(AppSession.user_id == user_id)
            .order_by(AppSession.started_at.desc())
            .limit(limit)
        )
        return [
            UserVisit(
                id=visit.id,
                device=visit.device_type,
                started_at=visit.started_at,
                last_seen_at=visit.last_seen_at,
                active_ms=visit.active_ms,
                songs_played=count,
            )
            for visit, count in rows
        ]


# In this order: Edge also says Chrome, and Chrome also says Safari.
_BROWSERS = {"Edg": "Edge", "OPR/": "Opera", "SamsungBrowser": "Samsung Internet",
             "Firefox": "Firefox", "FxiOS": "Firefox", "CriOS": "Chrome", "Chrome": "Chrome",
             "Safari": "Safari"}  # fmt: skip
_SYSTEMS = {"iPhone": "iPhone", "iPad": "iPad", "Android": "Android", "Windows": "Windows",
            "Mac OS": "Mac", "CrOS": "ChromeOS", "Linux": "Linux"}  # fmt: skip


def device_name(user_agent: str | None) -> str:
    text = user_agent or ""
    browser = next((name for mark, name in _BROWSERS.items() if mark in text), None)
    system = next((name for mark, name in _SYSTEMS.items() if mark in text), None)
    if browser and system:
        return f"{browser} on {system}"
    return browser or system or "Unknown device"
