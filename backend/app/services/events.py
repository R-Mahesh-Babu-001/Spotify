"""What was listened to, and for how long the app was used."""

from datetime import UTC, datetime, timedelta
from uuid import uuid7

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AppSession, PlayEvent, Song, User
from app.schemas.events import AppSessionIn, EventsIn, PlayIn

COUNT_AFTER_MS = 30_000
_KEEP_WAITING = timedelta(days=30)
_TOLERANCE_MS = 5_000


def counts_as_play(played_ms: int, duration_ms: int | None) -> bool:
    """After 30 seconds, or half of a song that is shorter than a minute."""
    half = duration_ms // 2 if duration_ms else COUNT_AFTER_MS
    return played_ms >= min(COUNT_AFTER_MS, half)


class _Clock:
    """Turns times of a device into ours, and refuses more time than has passed."""

    def __init__(self, sent_at: datetime) -> None:
        self.now = datetime.now(UTC)
        self._ahead = sent_at - self.now

    def time(self, value: datetime) -> datetime:
        return min(max(value - self._ahead, self.now - _KEEP_WAITING), self.now)

    def limit(self, spent_ms: int, since: datetime) -> int:
        passed = int((self.now - since) / timedelta(milliseconds=1))
        return min(spent_ms, passed + _TOLERANCE_MS)


async def record(session: AsyncSession, user: User, events: EventsIn) -> None:
    clock = _Clock(events.sent_at)
    if events.app_session:
        await _app_session(session, user, events.app_session, clock)
    if events.plays:
        await _plays(session, user, events.plays, clock)
    await session.commit()


async def _app_session(
    session: AsyncSession, user: User, visit: AppSessionIn, clock: _Clock
) -> None:
    started_at = clock.time(visit.started_at)
    row = insert(AppSession).values(
        id=visit.id,
        user_id=user.id,
        device_type=visit.device_type,
        started_at=started_at,
        last_seen_at=clock.now,
        active_ms=clock.limit(visit.active_ms, started_at),
    )
    await session.execute(
        row.on_conflict_do_update(
            index_elements=[AppSession.id],
            set_={
                "active_ms": func.greatest(AppSession.active_ms, row.excluded.active_ms),
                "last_seen_at": row.excluded.last_seen_at,
            },
            where=AppSession.user_id == user.id,
        )
    )


async def _plays(session: AsyncSession, user: User, plays: list[PlayIn], clock: _Clock) -> None:
    found = await session.execute(
        select(Song.id, Song.duration_ms).where(Song.id.in_({play.song_id for play in plays}))
    )
    durations = {row.id: row.duration_ms for row in found}
    visits = set(
        await session.scalars(
            select(AppSession.id).where(
                AppSession.user_id == user.id,
                AppSession.id.in_({play.app_session_id for play in plays if play.app_session_id}),
            )
        )
    )
    rows = {}
    for play in sorted(plays, key=lambda item: item.played_ms):
        if play.song_id not in durations:
            continue  # Deleted since. There is nothing left to count.
        started_at = clock.time(play.started_at)
        played_ms = clock.limit(play.played_ms, started_at)
        rows[play.id] = {
            "id": uuid7(),
            "client_event_id": play.id,
            "user_id": user.id,
            "song_id": play.song_id,
            "app_session_id": play.app_session_id if play.app_session_id in visits else None,
            "started_at": started_at,
            "played_ms": played_ms,
            "counted": counts_as_play(played_ms, durations[play.song_id]),
            "completed": play.completed,
            "skipped": play.skipped and not play.completed,
            "source": play.source,
        }
    if not rows:
        return
    insertion = insert(PlayEvent).values(list(rows.values()))
    new = insertion.excluded
    await session.execute(
        insertion.on_conflict_do_update(
            index_elements=[PlayEvent.client_event_id],
            set_={
                "played_ms": func.greatest(PlayEvent.played_ms, new.played_ms),
                "counted": or_(PlayEvent.counted, new.counted),
                "completed": or_(PlayEvent.completed, new.completed),
                "skipped": or_(PlayEvent.skipped, new.skipped),
            },
            where=(PlayEvent.user_id == user.id) & (PlayEvent.song_id == new.song_id),
        )
    )
