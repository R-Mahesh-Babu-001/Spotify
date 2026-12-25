"""The sections of the Home screen, in the order the team chose."""

from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models import (
    Artist,
    HomeSection,
    PlayEvent,
    Playlist,
    PlaylistSong,
    SectionKind,
    Song,
    User,
)
from app.schemas.songs import HomeSectionOut, PlaylistCard, PlaylistOut
from app.services.presenter import Presenter
from app.services.songs import WITH_DETAILS, is_listenable

ITEMS = 10
RECENT_ITEMS = 6
TRENDING_DAYS = 14
_ARTISTS_SHOWN = 2


class HomeService:
    def __init__(self, session: AsyncSession, present: Presenter) -> None:
        self._session = session
        self._present = present

    async def sections(self, user: User) -> list[HomeSectionOut]:
        """Sections with nothing to show are left out."""
        rows = await self._session.scalars(
            select(HomeSection).where(HomeSection.is_enabled).order_by(HomeSection.position)
        )
        result = []
        for section in rows.all():
            filled = HomeSectionOut(id=section.id, kind=section.kind, title=section.title)
            if section.kind is SectionKind.made_for_you:
                filled.playlists = await self._official_playlists()
            else:
                songs = await self._songs(section, user)
                filled.songs = [await self._present.song(song) for song in songs]
            if filled.songs or filled.playlists:
                result.append(filled)
        return result

    async def _songs(self, section: HomeSection, user: User) -> Sequence[Song]:
        query: Select[tuple[Song]] = select(Song).options(*WITH_DETAILS).where(is_listenable())
        limit = ITEMS
        match section.kind:
            case SectionKind.recently_played:
                plays = (
                    select(PlayEvent.song_id, func.max(PlayEvent.started_at).label("last"))
                    .where(PlayEvent.user_id == user.id)
                    .group_by(PlayEvent.song_id)
                    .subquery()
                )
                query = query.join(plays, plays.c.song_id == Song.id)
                query = query.order_by(plays.c.last.desc(), Song.id)
                limit = RECENT_ITEMS
            case SectionKind.trending:
                since = datetime.now(UTC) - timedelta(days=TRENDING_DAYS)
                counts = (
                    select(PlayEvent.song_id, func.count().label("plays"))
                    .where(PlayEvent.started_at >= since)
                    .group_by(PlayEvent.song_id)
                    .subquery()
                )
                query = query.join(counts, counts.c.song_id == Song.id)
                query = query.order_by(counts.c.plays.desc(), Song.id)
            case SectionKind.playlist:
                query = query.join(PlaylistSong, PlaylistSong.song_id == Song.id)
                query = query.where(PlaylistSong.playlist_id == section.playlist_id)
                query = query.order_by(PlaylistSong.position)
            case _:
                query = query.order_by(Song.release_date.desc().nulls_last(), Song.id.desc())
        return (await self._session.scalars(query.limit(limit))).all()

    async def _official_playlists(self) -> list[PlaylistCard]:
        playlists = (
            await self._session.scalars(
                select(Playlist)
                .where(Playlist.is_official, Playlist.is_public)
                .order_by(Playlist.id.desc())
                .limit(ITEMS)
            )
        ).all()
        artists = await self._artists([playlist.id for playlist in playlists])
        return [
            PlaylistCard(
                id=playlist.id,
                title=playlist.title,
                subtitle=", ".join(artists.get(playlist.id, [])[:_ARTISTS_SHOWN]),
                artwork=await self._present.artwork(playlist.artwork_key),
            )
            for playlist in playlists
        ]

    async def playlist(self, playlist_id: UUID) -> PlaylistOut:
        """An official playlist with the songs that can be played now."""
        playlist = await self._session.scalar(
            select(Playlist).where(
                Playlist.id == playlist_id, Playlist.is_official, Playlist.is_public
            )
        )
        if playlist is None:
            raise NotFoundError("This playlist does not exist.")
        songs = await self._session.scalars(
            select(Song)
            .options(*WITH_DETAILS)
            .join(PlaylistSong, PlaylistSong.song_id == Song.id)
            .where(PlaylistSong.playlist_id == playlist_id, is_listenable())
            .order_by(PlaylistSong.position)
        )
        artists = await self._artists([playlist_id])
        return PlaylistOut(
            id=playlist.id,
            title=playlist.title,
            subtitle=", ".join(artists.get(playlist_id, [])[:_ARTISTS_SHOWN]),
            artwork=await self._present.artwork(playlist.artwork_key),
            description=playlist.description,
            songs=[await self._present.song(song) for song in songs.all()],
        )

    async def _artists(self, playlist_ids: list[UUID]) -> dict[UUID, list[str]]:
        rows = await self._session.execute(
            select(PlaylistSong.playlist_id, Artist.name)
            .join(Song, Song.id == PlaylistSong.song_id)
            .join(Artist, Artist.id == Song.artist_id)
            .where(PlaylistSong.playlist_id.in_(playlist_ids), is_listenable())
            .order_by(PlaylistSong.playlist_id, PlaylistSong.position)
        )
        names: dict[UUID, list[str]] = {}
        for playlist_id, name in rows:
            found = names.setdefault(playlist_id, [])
            if name not in found:
                found.append(name)
        return names
