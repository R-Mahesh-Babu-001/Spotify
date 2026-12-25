"""Reading, editing and deleting songs."""

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, Select, and_, delete, func, not_, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.errors import NotFoundError
from app.core.pagination import fetch_offset, fetch_page
from app.models import (
    Album,
    Artist,
    Genre,
    HomePin,
    HomeSection,
    Image,
    PlayEvent,
    ProcessingStatus,
    PublishStatus,
    SectionKind,
    Song,
    StorageDeletion,
    User,
)
from app.schemas.admin import BulkAction, SongSort
from app.schemas.songs import AdminSongOut, SongUpdate
from app.services import audit
from app.services.presenter import Presenter
from app.storage import keys

WITH_DETAILS = (joinedload(Song.artist), joinedload(Song.album), joinedload(Song.genre))


class UnknownGenreError(NotFoundError):
    code = "unknown_genre"


def is_listenable() -> ColumnElement[bool]:
    """Scheduled songs appear when their time comes, without a job that has to publish them.

    A song with audio stays available while a new version of it is uploaded and processed.
    """
    return and_(
        Song.audio_key.is_not(None),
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
    query: Select[Song] = select(Song).options(*WITH_DETAILS).where(is_listenable())
    if genre:
        query = query.where(
            Song.genre_id == select(Genre.id).where(Genre.slug == genre).scalar_subquery()
        )
    return await fetch_page(session, query, Song.id, cursor=cursor, limit=limit)


async def list_all_songs(
    session: AsyncSession,
    *,
    search: str | None = None,
    publish_status: PublishStatus | None = None,
    processing_status: ProcessingStatus | None = None,
    sort: SongSort = SongSort.newest,
    cursor: str | None = None,
    limit: int = 30,
) -> tuple[Sequence[Song], str | None, int]:
    conditions: list[ColumnElement[bool]] = []
    released = and_(
        Song.publish_status == PublishStatus.scheduled, Song.publish_at <= datetime.now(UTC)
    )
    if publish_status is PublishStatus.published:
        conditions.append(or_(Song.publish_status == publish_status, released))
    elif publish_status:
        conditions += [Song.publish_status == publish_status, not_(released)]
    if processing_status:
        conditions.append(Song.processing_status == processing_status)
    if search and search.strip():
        conditions.append(Song.search_text.icontains(search.strip(), autoescape=True))
    query = select(Song).options(*WITH_DETAILS).where(*conditions)
    if sort is SongSort.most_played:
        counts = _play_counts().subquery()
        query = query.outerjoin(counts, counts.c.song_id == Song.id).order_by(
            counts.c.plays.desc().nulls_last()
        )
    elif sort is SongSort.by_title:
        query = query.order_by(func.lower(Song.title))
    songs, following = await fetch_offset(
        session, query.order_by(Song.id.desc()), cursor=cursor, limit=limit
    )
    total = await session.scalar(select(func.count()).select_from(Song).where(*conditions))
    return songs, following, total or 0


def _play_counts() -> Select[UUID, int]:
    return (
        select(PlayEvent.song_id, func.count().label("plays"))
        .where(PlayEvent.counted)
        .group_by(PlayEvent.song_id)
    )


async def admin_songs(
    session: AsyncSession, present: Presenter, songs: Sequence[Song]
) -> list[AdminSongOut]:
    ids = [song.id for song in songs]
    rows = await session.execute(_play_counts().where(PlayEvent.song_id.in_(ids)))
    plays = {row[0]: row[1] for row in rows}
    featured = set(
        await session.scalars(
            select(HomePin.song_id)
            .join(HomeSection, HomeSection.id == HomePin.section_id)
            .where(HomePin.song_id.in_(ids), HomeSection.kind == SectionKind.new_releases)
        )
    )
    return [
        await present.admin_song(song, plays.get(song.id, 0), featured=song.id in featured)
        for song in songs
    ]


async def feature_on_home(session: AsyncSession, song_id: UUID, *, featured: bool) -> None:
    """Pin the song in New Releases, or take it away. The caller commits."""
    section_id = await session.scalar(
        select(HomeSection.id)
        .where(HomeSection.kind == SectionKind.new_releases)
        .order_by(HomeSection.position)
        .limit(1)
        .with_for_update()
    )
    if section_id is None:
        return
    if not featured:
        await session.execute(
            delete(HomePin).where(HomePin.section_id == section_id, HomePin.song_id == song_id)
        )
        return
    first = select(func.coalesce(func.min(HomePin.position), 0) - 1).where(
        HomePin.section_id == section_id
    )
    row = insert(HomePin).values(
        section_id=section_id, song_id=song_id, position=first.scalar_subquery()
    )
    await session.execute(row.on_conflict_do_nothing())


async def refresh_search_text(session: AsyncSession, song_ids: Sequence[UUID]) -> None:
    """After an artist or album got another name."""
    if not song_ids:
        return
    artist = select(Artist.name).where(Artist.id == Song.artist_id).scalar_subquery()
    album = select(Album.title).where(Album.id == Song.album_id).scalar_subquery()
    await session.execute(
        update(Song)
        .where(Song.id.in_(song_ids))
        .values(
            search_text=func.concat_ws(
                " ", Song.title, artist, func.nullif(Song.featured_artists, ""), album
            )
        )
        .execution_options(synchronize_session=False)
    )


async def bulk_change(
    session: AsyncSession, actor: User, song_ids: list[UUID], action: BulkAction
) -> int:
    songs = (
        await session.scalars(select(Song).where(Song.id.in_(song_ids)).with_for_update())
    ).all()
    for song in songs:
        if action is BulkAction.delete:
            await _delete(session, actor, song)
            continue
        published = action is BulkAction.publish
        song.publish_status = PublishStatus.published if published else PublishStatus.hidden
        song.publish_at = None
        audit.record(
            session,
            actor,
            "song.published" if published else "song.hidden",
            target_type="song",
            target_id=song.id,
            target_name=song.title,
        )
    await session.commit()
    return len(songs)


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
    session: AsyncSession,
    actor: User,
    song_id: UUID,
    changes: SongUpdate,
    artwork: str | None = None,
) -> Song:
    """`artwork` is the new picture when `image_id` was sent, already prepared."""
    song = await get_song(session, song_id, include_hidden=True)
    sent: dict[str, Any] = changes.model_dump(exclude_unset=True)
    named = {name: sent.pop(name) for name in ("artist", "album", "genre") if name in sent}
    if "image_id" in sent:
        del sent["image_id"]
        song.artwork_key = artwork
    featured = sent.pop("feature_on_home", None)
    if featured is not None:
        await feature_on_home(session, song.id, featured=featured)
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


def upload_keys(song: Song) -> list[str]:
    """The upload that is not finished, and what was already made from it."""
    found = [key for key in (song.source_key, song.artwork_source_key) if key]
    if song.source_key:
        version = keys.version_of_upload(song.source_key)
        if version or not song.audio_key:
            found += keys.audio_files(song.id, version)
    return found


def file_keys(song: Song) -> list[str]:
    """Every file that belongs only to this song. Album covers are shared and stay."""
    found = [*upload_keys(song), song.audio_key, song.audio_high_key]
    if song.artwork_key:
        found += keys.covers(song.artwork_key)
    if song.audio_key or song.processing_status is not ProcessingStatus.awaiting_upload:
        found += keys.audio_files(song.id)
        if song.audio_key:
            found += keys.audio_files(song.id, keys.version_of_track(song.audio_key))
        found += keys.covers(keys.cover_prefix(song.id))
    return sorted({key for key in found if key})


async def delete_song(session: AsyncSession, actor: User, song_id: UUID) -> list[str]:
    """Delete the song and return its files, already queued for deletion."""
    files = await _delete(session, actor, await get_song(session, song_id, include_hidden=True))
    await session.commit()
    return files


async def _delete(session: AsyncSession, actor: User, song: Song) -> list[str]:
    files = file_keys(song)
    if song.artwork_key:
        image_id = UUID(song.artwork_key.split("/")[1])
        await session.execute(delete(Image).where(Image.id == image_id))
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
    return files


async def queue_deletions(session: AsyncSession, files: list[str]) -> None:
    if files:
        rows = [{"key": key} for key in files]
        await session.execute(insert(StorageDeletion).values(rows).on_conflict_do_nothing())
