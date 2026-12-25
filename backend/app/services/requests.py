"""Song requests, reported songs and feedback."""

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.core.pagination import fetch_page
from app.models import ListenerRequest, RequestKind, RequestStatus, User
from app.schemas.admin import RequestCreate, RequestOut
from app.services import audit
from app.services.songs import get_song


async def create(session: AsyncSession, user: User, body: RequestCreate) -> None:
    request = ListenerRequest(
        kind=body.kind,
        user_id=user.id,
        song_title=body.song_title,
        artist_name=body.artist_name,
        message=body.message,
    )
    if body.kind is RequestKind.report and body.song_id:
        song = await get_song(session, body.song_id)
        request.song_id, request.song_title = song.id, song.title
        request.artist_name = song.artist.name
    session.add(request)
    await session.commit()


async def _present(session: AsyncSession, rows: list[ListenerRequest]) -> list[RequestOut]:
    wanted = {row.user_id for row in rows if row.user_id}
    found = await session.execute(select(User.id, User.display_name).where(User.id.in_(wanted)))
    names = {row[0]: row[1] for row in found}
    return [
        RequestOut(
            id=row.id,
            kind=row.kind,
            status=row.status,
            user_name=names.get(row.user_id) if row.user_id else None,
            song_id=row.song_id,
            song_title=row.song_title,
            artist_name=row.artist_name,
            message=row.message,
            created_at=row.created_at,
        )
        for row in rows
    ]


async def page(
    session: AsyncSession,
    kind: RequestKind,
    status: RequestStatus | None,
    cursor: str | None,
    limit: int,
) -> tuple[list[RequestOut], str | None]:
    query = select(ListenerRequest).where(ListenerRequest.kind == kind)
    if status:
        query = query.where(ListenerRequest.status == status)
    rows, following = await fetch_page(
        session, query, ListenerRequest.id, cursor=cursor, limit=limit
    )
    return await _present(session, list(rows)), following


async def count_new(session: AsyncSession) -> int:
    query = select(func.count()).select_from(ListenerRequest)
    return await session.scalar(query.where(ListenerRequest.status == RequestStatus.new)) or 0


async def update_status(
    session: AsyncSession, actor: User, request_id: UUID, status: RequestStatus
) -> RequestOut:
    request = await session.get(ListenerRequest, request_id, with_for_update=True)
    if request is None:
        raise NotFoundError("This request does not exist any more.")
    if request.status is not status:
        audit.record(
            session,
            actor,
            "request.updated",
            target_type="request",
            target_id=request.id,
            target_name=request.song_title or "Feedback",
            details={"from": request.status, "to": status},
        )
        request.status, request.handled_by = status, actor.id
    await session.commit()
    await session.refresh(request)
    return (await _present(session, [request]))[0]
