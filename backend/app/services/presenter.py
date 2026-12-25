"""Turns database rows into API objects, with signed links to artwork."""

from datetime import UTC, datetime

from app.models import Album, Artist, Genre, ProcessingStatus, PublishStatus, Song
from app.schemas.songs import (
    AdminSongOut,
    AlbumOut,
    ArtistOut,
    Artwork,
    GenreOut,
    NamedItem,
    SongOut,
)
from app.storage import keys
from app.storage.client import ObjectStorage


def effective_status(song: Song) -> PublishStatus:
    """A scheduled song is published once its time has come. No job has to change the row."""
    if (
        song.publish_status is PublishStatus.scheduled
        and song.publish_at
        and song.publish_at <= datetime.now(UTC)
    ):
        return PublishStatus.published
    return song.publish_status


class Presenter:
    def __init__(self, storage: ObjectStorage) -> None:
        self._storage = storage

    async def artwork(self, prefix: str | None) -> Artwork | None:
        if prefix is None:
            return None
        links = {
            name: await self._storage.signed_image(keys.cover(prefix, size))
            for name, size in keys.COVER_SIZES.items()
        }
        return Artwork(**links)

    async def wide(self, prefix: str) -> str:
        return await self._storage.signed_image(keys.wide(prefix))

    async def song(self, song: Song) -> SongOut:
        album = song.album
        return SongOut(
            id=song.id,
            title=song.title,
            artist=NamedItem(id=song.artist.id, name=song.artist.name),
            album=NamedItem(id=album.id, name=album.title) if album else None,
            genre=NamedItem(id=song.genre.id, name=song.genre.name) if song.genre else None,
            featured_artists=song.featured_artists,
            duration_ms=song.duration_ms,
            release_date=song.release_date,
            explicit=song.explicit,
            allow_download=song.allow_download,
            artwork=await self.artwork(song.artwork_key or (album.artwork_key if album else None)),
        )

    async def admin_song(self, song: Song, plays: int, *, featured: bool) -> AdminSongOut:
        public = await self.song(song)
        return AdminSongOut(
            **dict(public),
            plays=plays,
            feature_on_home=featured,
            publish_status=effective_status(song),
            publish_at=song.publish_at,
            processing_status=song.processing_status,
            failure_code=song.failure_code,
            failure_detail=song.failure_detail,
            is_playable=song.audio_key is not None,
            can_retry=song.processing_status is ProcessingStatus.failed
            and song.source_key is not None,
            source_filename=song.source_filename,
            stored_bytes=song.stored_bytes,
            language=song.language,
            moods=song.moods,
            lyrics=song.lyrics,
            credits=song.credits,
            created_at=song.created_at,
            updated_at=song.updated_at,
        )

    async def artist(self, artist: Artist) -> ArtistOut:
        artwork = await self.artwork(artist.artwork_key)
        return ArtistOut(id=artist.id, name=artist.name, artwork=artwork)

    async def album(self, album: Album) -> AlbumOut:
        return AlbumOut(
            id=album.id,
            title=album.title,
            artist=NamedItem(id=album.artist.id, name=album.artist.name),
            release_date=album.release_date,
            artwork=await self.artwork(album.artwork_key),
        )

    async def genre(self, genre: Genre) -> GenreOut:
        return GenreOut(
            id=genre.id,
            name=genre.name,
            slug=genre.slug,
            artwork=await self.artwork(genre.artwork_key),
        )
