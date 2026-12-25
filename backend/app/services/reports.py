"""Dashboard, analytics and activity, counted from real plays and visits."""

import csv
import io
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import (
    ColumnElement,
    ColumnExpressionArgument,
    Date,
    Select,
    and_,
    case,
    distinct,
    func,
    literal_column,
    select,
    union,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.models import AppSession, Artist, Genre, PlayEvent, SearchMiss, Song, User
from app.schemas.admin import (
    ActivityItem,
    Analytics,
    ArtistCount,
    Dashboard,
    DayCount,
    DeviceShare,
    GenreShare,
    Metric,
    Period,
    SearchMissCount,
    SkippedSong,
    SongCount,
)
from app.services.presenter import Presenter
from app.services.songs import WITH_DETAILS

ZONE_NAME = "Asia/Kolkata"
# India has no daylight saving time, so a fixed offset is exact and needs no time zone files.
ZONE = timezone(timedelta(hours=5, minutes=30), ZONE_NAME)
_DAYS = {Period.today: 1, Period.week: 7, Period.month: 30, Period.quarter: 90}
_MIN_STARTS = 3
_BUSY_HOURS = 3


@dataclass(frozen=True)
class Span:
    start: datetime | None
    end: datetime

    def holds(self, column: InstrumentedAttribute[datetime]) -> ColumnElement[bool]:
        before = column < self.end
        return and_(column >= self.start, before) if self.start else before


def midnight(now: datetime) -> datetime:
    return now.astimezone(ZONE).replace(hour=0, minute=0, second=0, microsecond=0)


def spans(period: Period, now: datetime) -> tuple[Span, Span | None]:
    """The period, and the same stretch of time before it. The last day of both is just as long."""
    days = _DAYS.get(period)
    if days is None:
        return Span(None, now), None
    start, length = midnight(now) - timedelta(days=days - 1), timedelta(days=days)
    return Span(start, now), Span(start - length, now - length)


def local_day(column: ColumnElement[Any] | InstrumentedAttribute[Any]) -> ColumnElement[date]:
    return func.timezone(literal_column(f"'{ZONE_NAME}'"), column).cast(Date)


def change(value: float, before: float) -> float | None:
    return round((value - before) / before * 100, 1) if before else None


async def per_day(
    session: AsyncSession,
    value: ColumnElement[Any],
    column: InstrumentedAttribute[datetime],
    days: int,
    *conditions: ColumnExpressionArgument[bool],
) -> list[DayCount]:
    """One entry for each of the last days, also for those with nothing."""
    today = midnight(datetime.now(UTC))
    first = today - timedelta(days=days - 1)
    day = local_day(column)
    rows = await session.execute(
        select(day, value).where(column >= first, *conditions).group_by(day)
    )
    found = {when: int(amount or 0) for when, amount in rows}
    all_days = [(first + timedelta(days=number)).date() for number in range(days)]
    return [DayCount(day=when, value=found.get(when, 0)) for when in all_days]


async def top_songs(
    session: AsyncSession, present: Presenter, limit: int, *conditions: ColumnElement[bool]
) -> list[SongCount]:
    counts = (
        select(PlayEvent.song_id, func.count().label("plays"))
        .where(PlayEvent.counted, *conditions)
        .group_by(PlayEvent.song_id)
        .subquery()
    )
    rows = await session.execute(
        select(Song, counts.c.plays)
        .options(*WITH_DETAILS)
        .join(counts, counts.c.song_id == Song.id)
        .order_by(counts.c.plays.desc(), Song.id)
        .limit(limit)
    )
    result = []
    for song, plays in rows.all():
        shown = await present.song(song)
        result.append(
            SongCount(
                id=song.id,
                title=song.title,
                artist=song.artist.name,
                artwork=shown.artwork,
                plays=plays,
            )
        )
    return result


async def record_search_miss(session: AsyncSession, term: str) -> None:
    row = insert(SearchMiss).values(
        day=datetime.now(ZONE).date(), term=" ".join(term.lower().split()), count=1
    )
    await session.execute(
        row.on_conflict_do_update(
            index_elements=[SearchMiss.day, SearchMiss.term], set_={"count": SearchMiss.count + 1}
        )
    )
    await session.commit()


class Reports:
    def __init__(self, session: AsyncSession, present: Presenter) -> None:
        self._session = session
        self._present = present

    # Dashboard

    async def dashboard(self, period: Period) -> Dashboard:
        span, before = spans(period, datetime.now(UTC))
        now, old = await self._totals(span), await self._totals(before) if before else {}

        def metric(name: str) -> Metric:
            return Metric(value=now[name], change=change(now[name], old.get(name, 0)))

        days = 30 if period is Period.month else 7
        chart = await per_day(
            self._session, func.count(), PlayEvent.started_at, days, PlayEvent.counted
        )
        chart_span, chart_before = spans(
            Period.month if days == 30 else Period.week, datetime.now(UTC)
        )
        assert chart_before is not None  # noqa: S101 - only "all" has nothing before it
        return Dashboard(
            total_users=metric("total_users"),
            active_users=metric("active_users"),
            songs_played=metric("songs_played"),
            listening_ms=metric("listening_ms"),
            average_ms=metric("average_ms"),
            signups=metric("signups"),
            plays_per_day=chart,
            plays_change=change(await self._plays(chart_span), await self._plays(chart_before)),
            top_songs=await top_songs(
                self._session, self._present, 5, span.holds(PlayEvent.started_at)
            ),
        )

    async def _totals(self, span: Span) -> dict[str, int]:
        played = select(func.coalesce(func.sum(PlayEvent.played_ms), 0)).where(
            span.holds(PlayEvent.started_at)
        )
        in_app = select(func.coalesce(func.sum(AppSession.active_ms), 0)).where(
            span.holds(AppSession.started_at)
        )
        active_days = self._active_days(span).subquery()
        row = (
            await self._session.execute(
                select(
                    select(func.count())
                    .select_from(User)
                    .where(User.created_at < span.end)
                    .scalar_subquery(),
                    select(func.count(distinct(active_days.c.user_id))).scalar_subquery(),
                    played.scalar_subquery(),
                    in_app.scalar_subquery(),
                    select(func.count())
                    .select_from(User)
                    .where(span.holds(User.created_at))
                    .scalar_subquery(),
                )
            )
        ).one()
        users, active, listening, app_time, signups = (int(value) for value in row)
        return {
            "total_users": users,
            "active_users": active,
            "songs_played": await self._plays(span),
            "listening_ms": listening,
            "average_ms": app_time // active if active else 0,
            "signups": signups,
        }

    async def _plays(self, span: Span) -> int:
        query = select(func.count()).select_from(PlayEvent)
        query = query.where(PlayEvent.counted, span.holds(PlayEvent.started_at))
        return await self._session.scalar(query) or 0

    @staticmethod
    def _active_days(span: Span) -> Select[Any, Any]:
        """Each day on which each person opened the app or played something."""
        days = union(
            select(AppSession.user_id, local_day(AppSession.started_at).label("day")).where(
                span.holds(AppSession.started_at)
            ),
            select(PlayEvent.user_id, local_day(PlayEvent.started_at).label("day")).where(
                span.holds(PlayEvent.started_at)
            ),
        ).subquery()
        return select(days.c.user_id, days.c.day)

    async def activity(self, limit: int) -> list[ActivityItem]:
        plays = await self._session.execute(
            select(PlayEvent.started_at, User.id, User.display_name, Song.title)
            .join(User, User.id == PlayEvent.user_id)
            .join(Song, Song.id == PlayEvent.song_id)
            .where(PlayEvent.counted)
            .order_by(PlayEvent.started_at.desc())
            .limit(limit)
        )
        signups = await self._session.execute(
            select(User.created_at, User.id, User.display_name)
            .order_by(User.id.desc())
            .limit(limit)
        )
        items = [
            ActivityItem(kind="played", user_id=user_id, user_name=name, song_title=title, at=at)
            for at, user_id, name, title in plays
        ]
        items += [
            ActivityItem(kind="signed_up", user_id=user_id, user_name=name, song_title=None, at=at)
            for at, user_id, name in signups
        ]
        return sorted(items, key=lambda item: item.at, reverse=True)[:limit]

    # Analytics

    async def analytics(self, period: Period) -> Analytics:
        span, before = spans(period, datetime.now(UTC))
        returning = await self._returning(span)
        hours = await self._hours(span)
        return Analytics(
            returning=returning or 0,
            returning_change=await self._returning_change(returning, before),
            devices=await self._devices(span),
            plays_by_hour=hours,
            peak_hour=peak_hour(hours),
            top_genres=await self._genres(span),
            top_artists=await self._artists(span, before),
            top_songs=await top_songs(
                self._session, self._present, 10, span.holds(PlayEvent.started_at)
            ),
            most_skipped=await self._skipped(span),
            search_misses=await self._misses(span),
        )

    async def _returning(self, span: Span) -> float | None:
        days = self._active_days(span).subquery()
        people = (
            select(days.c.user_id, func.count().label("days")).group_by(days.c.user_id).subquery()
        )
        everyone, returned = (
            await self._session.execute(
                select(func.count(), func.count().filter(people.c.days > 1)).select_from(people)
            )
        ).one()
        return round(returned / everyone * 100, 1) if everyone else None

    async def _returning_change(self, now: float | None, before: Span | None) -> float | None:
        old = await self._returning(before) if before else None
        return None if now is None or old is None else round(now - old, 1)

    async def _devices(self, span: Span) -> list[DeviceShare]:
        rows = (
            await self._session.execute(
                select(AppSession.device_type, func.count())
                .where(span.holds(AppSession.started_at))
                .group_by(AppSession.device_type)
                .order_by(func.count().desc())
            )
        ).all()
        total = sum(count for _, count in rows)
        return [
            DeviceShare(device=device, share=round(count / total * 100, 1))
            for device, count in rows
        ]

    async def _hours(self, span: Span) -> list[list[int]]:
        local = func.timezone(literal_column(f"'{ZONE_NAME}'"), PlayEvent.started_at)
        day, hour = func.extract("isodow", local), func.extract("hour", local)
        rows = await self._session.execute(
            select(day, hour, func.count())
            .where(PlayEvent.counted, span.holds(PlayEvent.started_at))
            .group_by(day, hour)
        )
        table = [[0] * 24 for _ in range(7)]
        for weekday, at, count in rows:
            table[int(weekday) - 1][int(at)] = count
        return table

    async def _genres(self, span: Span) -> list[GenreShare]:
        counted = and_(PlayEvent.counted, span.holds(PlayEvent.started_at))
        rows = await self._session.execute(
            select(Genre.name, func.count())
            .join(Song, Song.genre_id == Genre.id)
            .join(PlayEvent, PlayEvent.song_id == Song.id)
            .where(counted)
            .group_by(Genre.id)
            .order_by(func.count().desc(), Genre.name)
            .limit(5)
        )
        total = await self._plays(span)
        return [GenreShare(name=name, share=round(count / total * 100, 1)) for name, count in rows]

    async def _artists(self, span: Span, before: Span | None) -> list[ArtistCount]:
        now = func.count().filter(span.holds(PlayEvent.started_at))
        old = func.count().filter(before.holds(PlayEvent.started_at)) if before else None
        start = before.start if before else None
        rows = (
            await self._session.execute(
                select(
                    Artist,
                    now,
                    old if old is not None else literal_column("0"),
                    func.mode().within_group(Genre.name),
                )
                .join(Song, Song.artist_id == Artist.id)
                .join(PlayEvent, PlayEvent.song_id == Song.id)
                .outerjoin(Genre, Genre.id == Song.genre_id)
                .where(PlayEvent.counted, *([PlayEvent.started_at >= start] if start else []))
                .group_by(Artist.id)
                .having(now > 0)
                .order_by(now.desc(), Artist.name)
                .limit(5)
            )
        ).all()
        return [
            ArtistCount(
                id=artist.id,
                name=artist.name,
                genre=genre,
                artwork=await self._present.artwork(artist.artwork_key),
                plays=plays,
                change=change(plays, earlier),
            )
            for artist, plays, earlier, genre in rows
        ]

    async def _skipped(self, span: Span) -> list[SkippedSong]:
        skips = func.sum(case((PlayEvent.skipped, 1), else_=0))
        rows = await self._session.execute(
            select(Song.id, Song.title, Artist.name, skips, func.count())
            .join(Song, Song.id == PlayEvent.song_id)
            .join(Artist, Artist.id == Song.artist_id)
            .where(span.holds(PlayEvent.started_at))
            .group_by(Song.id, Artist.name)
            # One start and one skip would be 100 percent, and say nothing.
            .having(func.count() >= _MIN_STARTS, skips > 0)
            .order_by((skips * 1.0 / func.count()).desc(), skips.desc(), Song.id)
            .limit(5)
        )
        return [
            SkippedSong(
                id=song_id,
                title=title,
                artist=artist,
                skips=skipped,
                rate=round(skipped / starts * 100, 1),
            )
            for song_id, title, artist, skipped, starts in rows
        ]

    async def _misses(self, span: Span) -> list[SearchMissCount]:
        total = func.sum(SearchMiss.count)
        query = select(SearchMiss.term, total).group_by(SearchMiss.term)
        if span.start:
            query = query.where(SearchMiss.day >= span.start.date())
        rows = await self._session.execute(query.order_by(total.desc(), SearchMiss.term).limit(10))
        return [SearchMissCount(term=term, count=count) for term, count in rows]

    async def export(self, period: Period) -> str:
        """The numbers of both pages as CSV, one value per row."""
        totals, details = await self.dashboard(period), await self.analytics(period)
        rows: list[Sequence[object]] = [
            ("Total users", "", totals.total_users.value),
            ("Active users", "", totals.active_users.value),
            ("Songs played", "", totals.songs_played.value),
            ("Listening time (minutes)", "", totals.listening_ms.value // 60_000),
            ("Average time per user (minutes)", "", totals.average_ms.value // 60_000),
            ("New signups", "", totals.signups.value),
            ("Returning users (%)", "", details.returning),
        ]
        rows += [("Devices (%)", item.device, item.share) for item in details.devices]
        rows += [("Plays per day", item.day, item.value) for item in totals.plays_per_day]
        names = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
        rows += [
            ("Plays by hour", f"{name} {hour:02}:00", count)
            for name, day in zip(names, details.plays_by_hour, strict=True)
            for hour, count in enumerate(day)
        ]
        rows += [("Genres (% of plays)", item.name, item.share) for item in details.top_genres]
        rows += [("Artists (plays)", item.name, item.plays) for item in details.top_artists]
        rows += [
            ("Songs (plays)", f"{item.title} - {item.artist}", item.plays)
            for item in details.top_songs
        ]
        rows += [
            ("Skip rate (%)", f"{item.title} - {item.artist}", item.rate)
            for item in details.most_skipped
        ]
        rows += [
            ("Searches with no results", item.term, item.count) for item in details.search_misses
        ]
        file = io.StringIO()
        writer = csv.writer(file)
        writer.writerow(("Metric", "Item", "Value"))
        writer.writerows([[_safe_cell(value) for value in row] for row in rows])
        # The mark at the start makes Excel read Indian scripts correctly.
        return "\ufeff" + file.getvalue()


def _safe_cell(value: object) -> object:
    """Spreadsheets run text that starts like a formula, and listeners choose some of it."""
    if isinstance(value, str) and value[:1] in {"=", "+", "-", "@", "\t", "\r"}:
        return "'" + value
    return value


def peak_hour(table: list[list[int]]) -> int | None:
    hours = [sum(day[hour] for day in table) for hour in range(24)]
    if not any(hours):
        return None
    return max(
        range(25 - _BUSY_HOURS), key=lambda first: (sum(hours[first : first + _BUSY_HOURS]), first)
    )
