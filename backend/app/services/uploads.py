"""Starting and finishing uploads. The files go from the browser straight to storage."""

from uuid import UUID, uuid7

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, ConflictError, StorageFullError
from app.models import ProcessingStatus, PublishStatus, Song, User
from app.schemas.songs import SignedUpload, SongUpload, StorageReport
from app.services import audit
from app.services.songs import (
    find_genre,
    find_or_create_album,
    find_or_create_artist,
    get_song,
    search_text,
)
from app.storage import keys
from app.storage.client import ObjectStorage

WARNING_SHARE = 0.8


class FileTooLargeError(AppError):
    code = "file_too_large"


class UploadIncompleteError(ConflictError):
    code = "upload_incomplete"


class NotRetryableError(ConflictError):
    code = "not_retryable"


async def storage_report(session: AsyncSession, settings: Settings) -> StorageReport:
    # Uploads that are still on their way count too, or many at once could pass the limit.
    waiting = func.coalesce(func.sum(Song.source_bytes).filter(Song.source_key.is_not(None)), 0)
    used = int(
        await session.scalar(select(func.coalesce(func.sum(Song.stored_bytes), 0) + waiting)) or 0
    )
    limit = settings.storage_limit_bytes
    return StorageReport(
        used_bytes=used,
        limit_bytes=limit,
        warning=used >= limit * WARNING_SHARE,
        full=used >= limit,
    )


class UploadService:
    def __init__(self, session: AsyncSession, storage: ObjectStorage, settings: Settings) -> None:
        self._session = session
        self._storage = storage
        self._settings = settings

    async def start(
        self, actor: User, upload: SongUpload
    ) -> tuple[Song, SignedUpload, SignedUpload | None]:
        artwork = upload.artwork
        size = upload.size_bytes + (artwork.size_bytes if artwork else 0)
        if upload.size_bytes > self._settings.upload_max_bytes:
            raise FileTooLargeError(f"Songs can be up to {self._settings.upload_max_mb} MB.")
        report = await storage_report(self._session, self._settings)
        if report.used_bytes + size > report.limit_bytes:
            raise StorageFullError("There is not enough storage left. Delete some songs first.")

        genre = await find_genre(self._session, upload.genre) if upload.genre else None
        artist = await find_or_create_artist(self._session, upload.artist)
        album = (
            await find_or_create_album(self._session, artist.id, upload.album)
            if upload.album
            else None
        )
        song_id = uuid7()
        song = Song(
            id=song_id,
            title=upload.title,
            artist_id=artist.id,
            album_id=album.id if album else None,
            genre_id=genre.id if genre else None,
            uploaded_by=actor.id,
            featured_artists=upload.featured_artists,
            language=upload.language,
            moods=upload.moods,
            release_date=upload.release_date,
            lyrics=upload.lyrics,
            credits=upload.credits,
            explicit=upload.explicit,
            allow_download=upload.allow_download,
            publish_status=upload.publish_status or PublishStatus.draft,
            publish_at=upload.publish_at,
            source_key=keys.source_audio(song_id),
            source_filename=upload.file_name,
            source_bytes=upload.size_bytes,
            artwork_source_key=keys.source_artwork(song_id) if artwork else None,
            search_text=search_text(
                upload.title, artist.name, upload.album, upload.featured_artists
            ),
        )
        self._session.add(song)
        await self._session.flush()
        audit.record(
            self._session,
            actor,
            "song.uploaded",
            target_type="song",
            target_id=song_id,
            target_name=upload.title,
        )
        audio = await self._sign(keys.source_audio(song_id), upload.content_type, upload.size_bytes)
        cover = (
            await self._sign(keys.source_artwork(song_id), artwork.content_type, artwork.size_bytes)
            if artwork
            else None
        )
        await self._session.commit()
        return await get_song(self._session, song_id, include_hidden=True), audio, cover

    async def _sign(self, key: str, content_type: str, size: int) -> SignedUpload:
        seconds = self._settings.upload_url_seconds
        url = await self._storage.signed_put(key, content_type, size, seconds)
        return SignedUpload(url=url, headers={"Content-Type": content_type})

    async def complete(self, song_id: UUID) -> Song:
        """Queue the song for processing. Calling it twice does no harm."""
        song = await get_song(self._session, song_id, include_hidden=True)
        if song.processing_status is not ProcessingStatus.awaiting_upload:
            return song
        stored = await self._storage.head(song.source_key or "")
        if stored is None or stored.size != song.source_bytes:
            raise UploadIncompleteError(
                "The audio file has not arrived completely. Upload it again."
            )
        if song.artwork_source_key and await self._storage.head(song.artwork_source_key) is None:
            raise UploadIncompleteError("The artwork has not arrived. Upload it again.")
        song.processing_status = ProcessingStatus.queued
        await self._session.commit()
        return await get_song(self._session, song_id, include_hidden=True)

    async def retry(self, song_id: UUID) -> Song:
        song = await get_song(self._session, song_id, include_hidden=True)
        if song.processing_status is not ProcessingStatus.failed or song.source_key is None:
            raise NotRetryableError("Only a failed song whose upload still exists can be retried.")
        song.processing_status = ProcessingStatus.queued
        song.failure_code = song.failure_detail = None
        await self._session.commit()
        return await get_song(self._session, song_id, include_hidden=True)
