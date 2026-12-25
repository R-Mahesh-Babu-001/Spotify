"""Reading, editing and deleting songs."""

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, Select, and_, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.errors import NotFoundError
from app.core.pagination import fetch_page
from app.models import (
    Album,
    Artist,
    Genre,
    ProcessingStatus,
    PublishStatus,
    Song,
    StorageDeletion,
    User,
)
from app.schemas.songs import SongUpdate
from app.services import audit
from app.storage import keys

WITH_DETAILS = (joinedload(Song.artist), joinedload(Song.album), joinedload(Song.genre))


class UnknownGenreError(NotFoundError):
    code = "unknown_genre"


def is_listenable() -> ColumnElement[bool]:
    """Scheduled songs appear when their time comes, without a job that has to publish them."""
    return and_(
        Song.processing_status == ProcessingStatus.ready,
        or_(
            Song.publish_status == PublishStatus.published,
            and_(
                Song.publish_status == PublishStatus.scheduled,
                Song.publish_at <= datetime.now(UTC),
            ),
        ),
    )


async def list_songs(
    session: AsyncSession, *, genre: str | None, cursor: str | None, limit: int
) -> tuple[Sequence[Song], str | None]:
    query: Select[tuple[Song]] = select(Song).options(*WITH_DETAILS).where(is_listenable())
    if genre:
        query = query.where(
            Song.genre_id == select(Genre.id).where(Genre.slug == genre).scalar_subquery()
        )
    return await fetch_page(session, query, Song.id, cursor=cursor, limit=limit)


async def list_all_songs(
    session: AsyncSession,
    *,
    publish_status: PublishStatus | None,
    processing_status: ProcessingStatus | None,
    cursor: str | None,
    limit: int,
) -> tuple[Sequence[Song], str | None]:
    query: Select[tuple[Song]] = select(Song).options(*WITH_DETAILS)
    if publish_status:
        query = query.where(Song.publish_status == publish_status)
    if processing_status:
        query = query.where(Song.processing_status == processing_status)
    return await fetch_page(session, query, Song.id, cursor=cursor, limit=limit)


async def get_song(session: AsyncSession, song_id: UUID, *, include_hidden: bool = False) -> Song:
    query = select(Song).options(*WITH_DETAILS).where(Song.id == song_id)
    if not include_hidden:
        query = query.where(is_listenable())
    song = await session.scalar(query.execution_options(populate_existing=True))
    if song is None:
        raise NotFoundError("This song does not exist or is not available.")
    return song


async def find_or_create_artist(session: AsyncSession, name: str) -> Artist:
    await session.execute(insert(Artist).values(name=name).on_conflict_do_nothing())
    found = await session.scalars(select(Artist).where(func.lower(Artist.name) == func.lower(name)))
    return found.one()


async def find_or_create_album(session: AsyncSession, artist_id: UUID, title: str) -> Album:
    row = insert(Album).values(title=title, artist_id=artist_id)
    await session.execute(row.on_conflict_do_nothing())
    found = await session.scalars(
        select(Album).where(
            Album.artist_id == artist_id, func.lower(Album.title) == func.lower(title)
        )
    )
    return found.one()


async def find_genre(session: AsyncSession, slug: str) -> Genre:
    genre = await session.scalar(select(Genre).where(Genre.slug == slug))
    if genre is None:
        raise UnknownGenreError("This genre does not exist.")
    return genre


def search_text(title: str, artist: str, album: str | None, featured: str | None) -> str:
    return " ".join(part for part in (title, artist, featured, album) if part)


async def update_song(
    session: AsyncSession, actor: User, song_id: UUID, changes: SongUpdate
) -> Song:
    song = await get_song(session, song_id, include_hidden=True)
    sent: dict[str, Any] = changes.model_dump(exclude_unset=True)
    named = {name: sent.pop(name) for name in ("artist", "album", "genre") if name in sent}
    if "publish_status" in sent:
        sent.setdefault("publish_at", None)
    for name, value in sent.items():
        setattr(song, name, value)

    artist, album = song.artist, song.album
    if "artist" in named:
        artist = await find_or_create_artist(session, named["artist"])
    if "album" in named or artist.id != song.artist_id:
        # An album belongs to one artist, so a new artist needs an album of their own.
        title = named.get("album", album.title if album else None)
        album = await find_or_create_album(session, artist.id, title) if title else None
    if "genre" in named:
        genre = await find_genre(session, named["genre"]) if named["genre"] else None
        song.genre_id = genre.id if genre else None
    song.artist_id = artist.id
    song.album_id = album.id if album else None
    song.search_text = search_text(
        song.title, artist.name, album.title if album else None, song.featured_artists
    )
    audit.record(
        session,
        actor,
        "song.updated",
        target_type="song",
        target_id=song.id,
        target_name=song.title,
        details={"fields": sorted(changes.model_fields_set)},
    )
    await session.commit()
    return await get_song(session, song_id, include_hidden=True)


def file_keys(song: Song) -> list[str]:
    """Every file that belongs only to this song. Album covers are shared and stay."""
    found = [song.source_key, song.artwork_source_key, song.audio_key, song.audio_high_key]
    if song.processing_status is not ProcessingStatus.awaiting_upload:
        found += [keys.track(song.id, 128), keys.track(song.id, 256), keys.original_audio(song.id)]
        found += keys.covers(keys.cover_prefix(song.id))
    return sorted({key for key in found if key})


async def delete_song(session: AsyncSession, actor: User, song_id: UUID) -> list[str]:
    """Delete the song and return its files, already queued for deletion."""
    song = await get_song(session, song_id, include_hidden=True)
    files = file_keys(song)
    await queue_deletions(session, files)
    audit.record(
        session,
        actor,
        "song.deleted",
        target_type="song",
        target_id=song.id,
        target_name=song.title,
    )
    await session.delete(song)
    await session.commit()
    return files


async def queue_deletions(session: AsyncSession, files: list[str]) -> None:
    if files:
        rows = [{"key": key} for key in files]
        await session.execute(insert(StorageDeletion).values(rows).on_conflict_do_nothing())
