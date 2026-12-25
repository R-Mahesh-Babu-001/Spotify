"""Playlists by the team. They have no owner, and stay drafts until they are published."""

from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models import Playlist, PlaylistSong, Song, User
from app.schemas.admin import OfficialPlaylist, OfficialPlaylistDetails, OfficialPlaylistSave
from app.services import audit
from app.services.images import ImageService
from app.services.presenter import Presenter
from app.services.songs import WITH_DETAILS


class OfficialPlaylists:
    def __init__(self, session: AsyncSession, present: Presenter, images: ImageService) -> None:
        self._session = session
        self._present = present
        self._images = images

    async def items(self) -> list[OfficialPlaylist]:
        rows = await self._session.execute(
            select(Playlist, func.count(PlaylistSong.song_id))
            .outerjoin(PlaylistSong, PlaylistSong.playlist_id == Playlist.id)
            .where(Playlist.is_official)
            .group_by(Playlist.id)
            .order_by(Playlist.updated_at.desc())
        )
        return [await self._item(playlist, count) for playlist, count in rows.all()]

    async def details(self, playlist_id: UUID) -> OfficialPlaylistDetails:
        playlist = await self._get(playlist_id)
        songs = await self._session.scalars(
            select(Song)
            .options(*WITH_DETAILS)
            .join(PlaylistSong, PlaylistSong.song_id == Song.id)
            .where(PlaylistSong.playlist_id == playlist_id)
            .order_by(PlaylistSong.position)
        )
        shown = [await self._present.song(song) for song in songs.all()]
        item = await self._item(playlist, len(shown))
        return OfficialPlaylistDetails(**dict(item), songs=shown)

    async def save(
        self, actor: User, playlist_id: UUID | None, body: OfficialPlaylistSave
    ) -> OfficialPlaylistDetails:
        """Create the playlist, or replace everything in it."""
        if playlist_id:
            playlist = await self._get(playlist_id)
        else:
            playlist = Playlist(is_official=True, owner_id=None)
            self._session.add(playlist)
        playlist.title = body.title
        playlist.description = body.description or None
        playlist.is_public = body.is_public
        playlist.updated_at = func.now()
        if "image_id" in body.model_fields_set:
            playlist.artwork_key = await self._images.replace(playlist.artwork_key, body.image_id)
        await self._session.flush()

        wanted = list(dict.fromkeys(body.song_ids))
        known = set(await self._session.scalars(select(Song.id).where(Song.id.in_(wanted))))
        await self._session.execute(
            delete(PlaylistSong).where(PlaylistSong.playlist_id == playlist.id)
        )
        self._session.add_all(
            PlaylistSong(playlist_id=playlist.id, song_id=song_id, position=position)
            for position, song_id in enumerate(song_id for song_id in wanted if song_id in known)
        )
        self._record(actor, playlist, "updated" if playlist_id else "created")
        saved_id = playlist.id
        await self._session.commit()
        return await self.details(saved_id)

    async def delete(self, actor: User, playlist_id: UUID) -> None:
        playlist = await self._get(playlist_id)
        self._record(actor, playlist, "deleted")
        await self._images.drop(playlist.artwork_key)
        await self._session.delete(playlist)
        await self._session.commit()

    async def _get(self, playlist_id: UUID) -> Playlist:
        playlist = await self._session.scalar(
            select(Playlist)
            .where(Playlist.id == playlist_id, Playlist.is_official)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if playlist is None:
            raise NotFoundError("This playlist does not exist any more.")
        return playlist

    async def _item(self, playlist: Playlist, count: int) -> OfficialPlaylist:
        return OfficialPlaylist(
            id=playlist.id,
            title=playlist.title,
            description=playlist.description,
            is_public=playlist.is_public,
            song_count=count,
            artwork=await self._present.artwork(playlist.artwork_key),
            updated_at=playlist.updated_at,
        )

    def _record(self, actor: User, playlist: Playlist, action: str) -> None:
        audit.record(
            self._session,
            actor,
            f"playlist.{action}",
            target_type="playlist",
            target_id=playlist.id,
            target_name=playlist.title,
            details={"published": playlist.is_public},
        )
