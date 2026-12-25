"""What belongs to one listener: likes, playlists, history, and everything with a list of songs."""

from collections.abc import Sequence
from typing import Any
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    ColumnExpressionArgument,
    Select,
    Subquery,
    delete,
    func,
    or_,
    select,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.errors import ConflictError, NotFoundError
from app.models import (
    Album,
    Artist,
    Genre,
    Like,
    PlayEvent,
    Playlist,
    PlaylistSong,
    Song,
    User,
)
from app.schemas.library import (
    MAX_SONGS,
    CollectionKind,
    CollectionOut,
    LibraryItem,
    PlaylistCreate,
    PlaylistRef,
    PlaylistUpdate,
)
from app.schemas.songs import SongOut
from app.services.presenter import Presenter
from app.services.songs import WITH_DETAILS, get_song, is_listenable

MAX_PLAYLISTS = 500
RECENT_SONGS = 50


class PlaylistChangedError(ConflictError):
    code = "playlist_changed"


class LimitReachedError(ConflictError):
    code = "limit_reached"


def last_plays(user: User) -> Subquery:
    """When this listener last played each song."""
    return (
        select(PlayEvent.song_id, func.max(PlayEvent.started_at).label("last"))
        .where(PlayEvent.user_id == user.id, PlayEvent.counted)
        .group_by(PlayEvent.song_id)
        .subquery()
    )


class LibraryService:
    def __init__(self, session: AsyncSession, present: Presenter, user: User) -> None:
        self._session = session
        self._present = present
        self._user = user

    # Likes

    async def liked_ids(self) -> Sequence[UUID]:
        query = select(Like.song_id).where(Like.user_id == self._user.id)
        return (await self._session.scalars(query)).all()

    async def like(self, song_id: UUID) -> None:
        await get_song(self._session, song_id)
        row = insert(Like).values(user_id=self._user.id, song_id=song_id)
        await self._session.execute(row.on_conflict_do_nothing())
        await self._session.commit()

    async def unlike(self, song_id: UUID) -> None:
        await self._session.execute(
            delete(Like).where(Like.user_id == self._user.id, Like.song_id == song_id)
        )
        await self._session.commit()

    async def liked_songs(self) -> CollectionOut:
        songs = await self._songs(
            self._playable()
            .join(Like, Like.song_id == Song.id)
            .where(Like.user_id == self._user.id)
            .order_by(Like.created_at.desc(), Song.id)
        )
        return CollectionOut(
            kind=CollectionKind.liked, id=None, title="Liked Songs", artwork=None, songs=songs
        )

    async def recently_played(self) -> CollectionOut:
        plays = last_plays(self._user)
        songs = await self._songs(
            self._playable()
            .join(plays, plays.c.song_id == Song.id)
            .order_by(plays.c.last.desc(), Song.id),
            limit=RECENT_SONGS,
        )
        return CollectionOut(
            kind=CollectionKind.recent, id=None, title="Recently played", artwork=None, songs=songs
        )

    # Artists, albums and genres

    async def album(self, album_id: UUID) -> CollectionOut:
        album = await self._session.scalar(
            select(Album).options(joinedload(Album.artist)).where(Album.id == album_id)
        )
        order = (Song.track_number.asc().nulls_last(), Song.id)
        songs = await self._songs_where(Song.album_id == album_id, *order) if album else []
        if album is None or not songs:
            raise NotFoundError("This album does not exist or is not available.")
        artwork = await self._present.artwork(album.artwork_key) or songs[0].artwork
        return CollectionOut(
            kind=CollectionKind.album,
            id=album.id,
            title=album.title,
            subtitle=album.artist.name,
            artwork=artwork,
            songs=songs,
        )

    async def artist(self, artist_id: UUID) -> CollectionOut:
        artist = await self._session.get(Artist, artist_id)
        order = (Song.release_date.desc().nulls_last(), Song.id.desc())
        songs = await self._songs_where(Song.artist_id == artist_id, *order) if artist else []
        if artist is None or not songs:
            raise NotFoundError("This artist does not exist or is not available.")
        return CollectionOut(
            kind=CollectionKind.artist,
            id=artist.id,
            title=artist.name,
            description=artist.bio,
            artwork=await self._present.artwork(artist.artwork_key) or songs[0].artwork,
            songs=songs,
        )

    async def genre(self, slug: str) -> CollectionOut:
        genre = await self._session.scalar(select(Genre).where(Genre.slug == slug))
        if genre is None:
            raise NotFoundError("This genre does not exist.")
        return CollectionOut(
            kind=CollectionKind.genre,
            id=genre.id,
            title=genre.name,
            artwork=await self._present.artwork(genre.artwork_key),
            songs=await self._songs_where(Song.genre_id == genre.id, Song.id.desc()),
        )

    # Playlists

    async def playlist(self, playlist_id: UUID) -> CollectionOut:
        playlist = await self._session.scalar(
            select(Playlist).where(
                Playlist.id == playlist_id,
                or_(Playlist.is_public, Playlist.owner_id == self._user.id),
            )
        )
        if playlist is None:
            raise NotFoundError("This playlist does not exist or is private.")
        songs = await self._songs(
            self._playable()
            .join(PlaylistSong, PlaylistSong.song_id == Song.id)
            .where(PlaylistSong.playlist_id == playlist_id)
            .order_by(PlaylistSong.position)
        )
        artwork = await self._present.artwork(playlist.artwork_key)
        return CollectionOut(
            kind=CollectionKind.playlist,
            id=playlist.id,
            title=playlist.title,
            description=playlist.description,
            artwork=artwork or (songs[0].artwork if songs else None),
            is_mine=self._is_mine(playlist),
            is_public=playlist.is_public,
            songs=songs,
        )

    async def create_playlist(self, body: PlaylistCreate) -> PlaylistRef:
        # Two requests at the same time must not both pass the limit.
        await self._session.execute(
            select(User.id).where(User.id == self._user.id).with_for_update()
        )
        owned = await self._session.scalar(
            select(func.count()).select_from(Playlist).where(Playlist.owner_id == self._user.id)
        )
        if (owned or 0) >= MAX_PLAYLISTS:
            raise LimitReachedError(f"You can have up to {MAX_PLAYLISTS} playlists.")
        playlist = Playlist(
            owner_id=self._user.id,
            title=body.title,
            description=body.description or None,
            is_public=body.is_public,
        )
        self._session.add(playlist)
        await self._session.flush()
        if body.song_id:
            await get_song(self._session, body.song_id)
            self._session.add(
                PlaylistSong(playlist_id=playlist.id, song_id=body.song_id, position=0)
            )
        await self._session.commit()
        return PlaylistRef(id=playlist.id, title=playlist.title)

    async def update_playlist(self, playlist_id: UUID, changes: PlaylistUpdate) -> None:
        playlist = await self._own_playlist(playlist_id)
        for name, value in changes.model_dump(exclude_unset=True).items():
            setattr(playlist, name, value or None if name == "description" else value)
        await self._session.commit()

    async def delete_playlist(self, playlist_id: UUID) -> None:
        await self._session.delete(await self._own_playlist(playlist_id))
        await self._session.commit()

    async def add_song(self, playlist_id: UUID, song_id: UUID, position: int | None) -> None:
        """Adding a song that is already there changes nothing."""
        playlist = await self._own_playlist(playlist_id)
        await get_song(self._session, song_id)
        entries = await self._entries(playlist_id)
        if any(entry.song_id == song_id for entry in entries):
            return
        if len(entries) >= MAX_SONGS:
            raise LimitReachedError(f"A playlist can have up to {MAX_SONGS} songs.")
        added = PlaylistSong(playlist_id=playlist_id, song_id=song_id, position=len(entries))
        self._session.add(added)
        entries.insert(len(entries) if position is None else position, added)
        await self._save_order(playlist, entries)

    async def remove_song(self, playlist_id: UUID, song_id: UUID) -> None:
        playlist = await self._own_playlist(playlist_id)
        entries = await self._entries(playlist_id)
        for entry in entries:
            if entry.song_id == song_id:
                await self._session.delete(entry)
        await self._save_order(playlist, [entry for entry in entries if entry.song_id != song_id])

    async def reorder(self, playlist_id: UUID, song_ids: list[UUID]) -> None:
        playlist = await self._own_playlist(playlist_id)
        entries = {entry.song_id: entry for entry in await self._entries(playlist_id)}
        visible = set(
            await self._session.scalars(
                select(Song.id).where(Song.id.in_(entries.keys()), is_listenable())
            )
        )
        if len(song_ids) != len(visible) or set(song_ids) != visible:
            raise PlaylistChangedError("This playlist was changed somewhere else. Load it again.")
        # Songs that cannot be played now are not shown. They wait at the end.
        hidden = [entry for song_id, entry in entries.items() if song_id not in visible]
        await self._save_order(playlist, [entries[song_id] for song_id in song_ids] + hidden)

    async def _own_playlist(self, playlist_id: UUID) -> Playlist:
        """Locked until the commit, so two changes at once cannot mix up the order."""
        playlist = await self._session.scalar(
            select(Playlist)
            .where(Playlist.id == playlist_id, Playlist.owner_id == self._user.id)
            .where(~Playlist.is_official)
            .with_for_update()
        )
        if playlist is None:
            raise NotFoundError("This playlist does not exist or is not yours.")
        return playlist

    async def _entries(self, playlist_id: UUID) -> list[PlaylistSong]:
        query = select(PlaylistSong).where(PlaylistSong.playlist_id == playlist_id)
        return list(await self._session.scalars(query.order_by(PlaylistSong.position)))

    async def _save_order(self, playlist: Playlist, entries: list[PlaylistSong]) -> None:
        for position, entry in enumerate(entries):
            entry.position = position
        playlist.updated_at = func.now()
        await self._session.commit()

    def _is_mine(self, playlist: Playlist) -> bool:
        return playlist.owner_id == self._user.id and not playlist.is_official

    # The Library screen

    async def items(self) -> list[LibraryItem]:
        """Own playlists, liked songs, and the albums and artists of liked songs."""
        items = await self._own_playlists()
        likes = (
            await self._session.execute(
                select(Song, Like.created_at)
                .options(*WITH_DETAILS)
                .join(Like, Like.song_id == Song.id)
                .where(Like.user_id == self._user.id, is_listenable())
                .order_by(Like.created_at.desc())
            )
        ).all()
        plays = last_plays(self._user)
        rows = await self._session.execute(select(plays.c.song_id, plays.c.last))
        played = {row.song_id: row.last for row in rows}

        groups: dict[tuple[CollectionKind, UUID | None], LibraryItem] = {}
        for song, liked_at in likes:
            owners: list[tuple[CollectionKind, UUID | None, str, str | None, str | None]] = [
                (CollectionKind.liked, None, "Liked Songs", None, song.artwork_key),
                (CollectionKind.artist, song.artist.id, song.artist.name, None,
                 song.artist.artwork_key or song.artwork_key),
            ]  # fmt: skip
            if song.album:
                cover = song.album.artwork_key or song.artwork_key
                album = (song.album.id, song.album.title, song.artist.name, cover)
                owners.append((CollectionKind.album, *album))
            for kind, owner_id, title, subtitle, cover in owners:
                item = groups.get((kind, owner_id))
                if item is None:
                    item = groups[kind, owner_id] = LibraryItem(
                        kind=kind,
                        id=owner_id,
                        title=title,
                        subtitle=subtitle,
                        song_count=0,
                        artwork=await self._present.artwork(cover),
                        added_at=liked_at,
                        played_at=None,
                    )
                item.song_count += 1
                last = played.get(song.id)
                if last and (item.played_at is None or last > item.played_at):
                    item.played_at = last
        return items + list(groups.values())

    async def _own_playlists(self) -> list[LibraryItem]:
        plays = last_plays(self._user)
        first = (
            select(func.coalesce(Song.artwork_key, Album.artwork_key))
            .select_from(PlaylistSong)
            .join(Song, Song.id == PlaylistSong.song_id)
            .outerjoin(Album, Album.id == Song.album_id)
            .where(PlaylistSong.playlist_id == Playlist.id, is_listenable())
            .order_by(PlaylistSong.position)
            .limit(1)
            .scalar_subquery()
        )
        rows = await self._session.execute(
            select(Playlist, func.count(Song.id), func.max(plays.c.last), first)
            .outerjoin(PlaylistSong, PlaylistSong.playlist_id == Playlist.id)
            .outerjoin(Song, (Song.id == PlaylistSong.song_id) & is_listenable())
            .outerjoin(plays, plays.c.song_id == Song.id)
            .where(Playlist.owner_id == self._user.id, ~Playlist.is_official)
            .group_by(Playlist.id)
            .order_by(Playlist.id.desc())
        )
        return [
            LibraryItem(
                kind=CollectionKind.playlist,
                id=playlist.id,
                title=playlist.title,
                subtitle=None,
                song_count=count,
                artwork=await self._present.artwork(playlist.artwork_key or cover),
                added_at=playlist.created_at,
                played_at=last,
            )
            for playlist, count, last, cover in rows
        ]

    # Songs

    async def lookup(self, ids: list[UUID]) -> list[SongOut]:
        """The songs that can still be played, in the order asked for."""
        found = {song.id: song for song in await self._songs_where(Song.id.in_(ids), Song.id)}
        return [found[song_id] for song_id in ids if song_id in found]

    def _playable(self) -> Select[Song]:
        return select(Song).options(*WITH_DETAILS).where(is_listenable())

    async def _songs_where(
        self, condition: ColumnElement[bool], *order: ColumnExpressionArgument[Any]
    ) -> list[SongOut]:
        return await self._songs(self._playable().where(condition).order_by(*order))

    async def _songs(self, query: Select[Song], limit: int = MAX_SONGS) -> list[SongOut]:
        songs = await self._session.scalars(query.limit(limit))
        return [await self._present.song(song) for song in songs]
