"""Messages to listeners. They arrive inside the app."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid7

from sqlalchemy import exists, func, literal, not_, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.models import (
    AppSession,
    Audience,
    Broadcast,
    Notification,
    PlayEvent,
    User,
    UserStatus,
)
from app.schemas.admin import BroadcastCreate, BroadcastOut, NotificationOut
from app.services import audit
from app.services.images import ImageService
from app.services.presenter import Presenter
from app.services.users import INACTIVE_AFTER

HISTORY = timedelta(days=30)
_SHOWN = 50


async def deliver_due(session: AsyncSession) -> None:
    """Hand out every broadcast whose time has come. The caller commits.

    This runs whenever somebody looks at notifications. So there is no job that has to wait for
    the right moment, and the database can sleep. Everything is measured at `send_at`, so it makes
    no difference who looks first, or when.
    """
    due = await session.scalars(
        select(Broadcast)
        .where(Broadcast.delivered_at.is_(None), Broadcast.send_at <= datetime.now(UTC))
        .with_for_update(skip_locked=True)
    )
    for broadcast in due.all():
        since = broadcast.send_at - INACTIVE_AFTER
        active = or_(
            exists().where(
                AppSession.user_id == User.id,
                AppSession.started_at <= broadcast.send_at,
                AppSession.last_seen_at >= since,
            ),
            exists().where(
                PlayEvent.user_id == User.id,
                PlayEvent.started_at.between(since, broadcast.send_at),
            ),
        )
        people = select(User.id).where(
            User.status == UserStatus.active, User.created_at <= broadcast.send_at
        )
        if broadcast.audience is not Audience.all:
            people = people.where(active if broadcast.audience is Audience.active else not_(active))
        user_ids = (await session.scalars(people)).all()
        for start in range(0, len(user_ids), 1000):
            await session.execute(
                insert(Notification),
                [
                    {
                        "id": uuid7(),
                        "user_id": user_id,
                        "title": broadcast.title,
                        "body": broadcast.body,
                        "broadcast_id": broadcast.id,
                        "created_by": broadcast.created_by,
                        "created_at": broadcast.send_at,
                    }
                    for user_id in user_ids[start : start + 1000]
                ],
            )
        broadcast.delivered_at = datetime.now(UTC)
    await session.flush()


# For the team


class Broadcasts:
    def __init__(self, session: AsyncSession, images: ImageService) -> None:
        self._session = session
        self._images = images

    async def send(self, actor: User, body: BroadcastCreate) -> BroadcastOut:
        now = datetime.now(UTC)
        if body.send_at and body.send_at < now - timedelta(minutes=5):
            raise ConflictError("This time has already passed. Choose another one.")
        broadcast = Broadcast(
            title=body.title,
            body=body.body,
            audience=body.audience,
            image_key=await self._images.replace(None, body.image_id, wide=True),
            send_at=max(body.send_at or now, now),
            created_by=actor.id,
        )
        self._session.add(broadcast)
        await self._session.flush()
        audit.record(
            self._session,
            actor,
            "notification.scheduled" if body.send_at else "notification.sent",
            target_type="notification",
            target_id=broadcast.id,
            target_name=body.title,
            details={"audience": body.audience},
        )
        await deliver_due(self._session)
        await self._session.commit()
        return (await self._read(broadcast.id))[0]

    async def history(self) -> list[BroadcastOut]:
        await deliver_due(self._session)
        await self._session.commit()
        return await self._read(None)

    async def _read(self, only: UUID | None) -> list[BroadcastOut]:
        counts = (
            select(
                Notification.broadcast_id,
                func.count().label("recipients"),
                func.count(Notification.read_at).label("opened"),
            )
            .group_by(Notification.broadcast_id)
            .subquery()
        )
        query = select(Broadcast, counts.c.recipients, counts.c.opened).outerjoin(
            counts, counts.c.broadcast_id == Broadcast.id
        )
        query = (
            query.where(Broadcast.id == only)
            if only
            else query.where(Broadcast.send_at >= datetime.now(UTC) - HISTORY)
        )
        rows = await self._session.execute(query.order_by(Broadcast.send_at.desc()).limit(100))
        return [
            BroadcastOut(
                id=row.id,
                title=row.title,
                body=row.body,
                audience=row.audience,
                send_at=row.send_at,
                delivered=row.delivered_at is not None,
                recipients=recipients or 0,
                opened=opened or 0,
            )
            for row, recipients, opened in rows
        ]

    async def cancel(self, actor: User, broadcast_id: UUID) -> None:
        broadcast = await self._session.get(Broadcast, broadcast_id, with_for_update=True)
        if broadcast is None:
            raise NotFoundError("This notification does not exist any more.")
        if broadcast.delivered_at or broadcast.send_at <= datetime.now(UTC):
            raise ConflictError("This notification has already been sent.")
        await self._images.drop(broadcast.image_key)
        audit.record(
            self._session,
            actor,
            "notification.cancelled",
            target_type="notification",
            target_id=broadcast.id,
            target_name=broadcast.title,
        )
        await self._session.delete(broadcast)
        await self._session.commit()


# For one listener


async def my_notifications(
    session: AsyncSession, present: Presenter, user: User
) -> list[NotificationOut]:
    await deliver_due(session)
    await session.commit()
    rows = await session.execute(
        select(Notification, Broadcast.image_key)
        .outerjoin(Broadcast, Broadcast.id == Notification.broadcast_id)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(_SHOWN)
    )
    return [
        NotificationOut(
            id=item.id,
            title=item.title,
            body=item.body,
            image=await present.wide(image) if image else None,
            created_at=item.created_at,
            is_read=item.read_at is not None,
        )
        for item, image in rows
    ]


async def count_unread(session: AsyncSession, user: User) -> int:
    await deliver_due(session)
    await session.commit()
    query = select(func.count()).select_from(Notification)
    return (
        await session.scalar(
            query.where(Notification.user_id == user.id, Notification.read_at.is_(None))
        )
        or 0
    )


async def mark_read(session: AsyncSession, user: User) -> None:
    await session.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.read_at.is_(None))
        .values(read_at=literal(datetime.now(UTC)))
    )
    await session.commit()
