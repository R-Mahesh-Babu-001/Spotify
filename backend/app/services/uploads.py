"""Starting and finishing uploads. The files go from the browser straight to storage."""

from http import HTTPStatus
from uuid import UUID, uuid7

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, ConflictError, StorageFullError
from app.models import Image, ProcessingStatus, PublishStatus, Song, User
from app.schemas.songs import AudioUpload, SignedUpload, SongUpload, StorageReport
from app.services import audit
from app.services.app_config import get_config
from app.services.songs import (
    feature_on_home,
    find_genre,
    find_or_create_album,
    find_or_create_artist,
    get_song,
    queue_deletions,
    search_text,
    upload_keys,
)
from app.storage import keys
from app.storage.client import ObjectStorage, StorageRefusedError

WARNING_SHARE = 0.8


class FileTooLargeError(AppError):
    code = "file_too_large"


class UploadIncompleteError(ConflictError):
    code = "upload_incomplete"


class StorageNotReadyError(AppError):
    status = HTTPStatus.SERVICE_UNAVAILABLE
    code = "storage_not_ready"


class NotRetryableError(ConflictError):
    code = "not_retryable"


async def upload_limit_mb(session: AsyncSession, settings: Settings) -> int:
    return (await get_config(session)).upload_max_mb or settings.upload_max_mb


async def storage_report(session: AsyncSession, settings: Settings) -> StorageReport:
    # Uploads that are still on their way count too, or many at once could pass the limit.
    waiting = func.coalesce(func.sum(Song.source_bytes).filter(Song.source_key.is_not(None)), 0)
    pictures = select(
        func.coalesce(func.sum(func.coalesce(Image.stored_bytes, Image.source_bytes)), 0)
    ).scalar_subquery()
    used = int(
        await session.scalar(
            select(func.coalesce(func.sum(Song.stored_bytes), 0) + waiting + pictures)
        )
        or 0
    )
    limit = settings.storage_limit_bytes
    return StorageReport(
        used_bytes=used,
        limit_bytes=limit,
        warning=used >= limit * WARNING_SHARE,
        full=used >= limit,
        upload_max_mb=await upload_limit_mb(session, settings),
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
        await self._check_size(upload.size_bytes, size)
        await self._check_storage()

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
        if upload.feature_on_home:
            await feature_on_home(self._session, song_id, featured=True)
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

    async def _check_storage(self) -> None:
        try:
            await self._storage.open_for_uploads(
                [self._settings.app_url, *self._settings.cors_origins]
            )
        except StorageRefusedError as error:
            raise StorageNotReadyError(
                f"The music storage refuses this server ({error.reason}). "
                "Check S3_ACCESS_KEY and S3_SECRET_KEY in the settings of the server."
            ) from error

    async def _check_size(self, audio_bytes: int, all_bytes: int) -> None:
        limit = await upload_limit_mb(self._session, self._settings)
        if audio_bytes > limit * 1_000_000:
            raise FileTooLargeError(f"Songs can be up to {limit} MB.")
        report = await storage_report(self._session, self._settings)
        if report.used_bytes + all_bytes > report.limit_bytes:
            raise StorageFullError("There is not enough storage left. Delete some songs first.")

    async def replace_audio(
        self, actor: User, song_id: UUID, upload: AudioUpload
    ) -> tuple[Song, SignedUpload]:
        """The old version plays until the new one is ready, and stays if it fails."""
        await self._check_size(upload.size_bytes, upload.size_bytes)
        await self._check_storage()
        song = await get_song(self._session, song_id, include_hidden=True)
        await self._session.refresh(song, with_for_update={"of": Song})
        if song.processing_status in {ProcessingStatus.queued, ProcessingStatus.processing}:
            raise ConflictError("This song is still being processed. Try again in a moment.")
        if song.source_key:
            # Artwork that was sent with the first upload is still wanted.
            unused = [key for key in upload_keys(song) if key != song.artwork_source_key]
            await queue_deletions(self._session, unused)
        key = song.source_key = keys.replacement(song.id, uuid7())
        song.source_filename, song.source_bytes = upload.file_name, upload.size_bytes
        song.processing_status = ProcessingStatus.awaiting_upload
        song.failure_code = song.failure_detail = None
        audit.record(
            self._session,
            actor,
            "song.audio_replaced",
            target_type="song",
            target_id=song.id,
            target_name=song.title,
        )
        link = await self._sign(key, upload.content_type, upload.size_bytes)
        await self._session.commit()
        return await get_song(self._session, song_id, include_hidden=True), link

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

    async def retry(self, actor: User, song_id: UUID) -> Song:
        song = await get_song(self._session, song_id, include_hidden=True)
        if song.processing_status is not ProcessingStatus.failed or song.source_key is None:
            raise NotRetryableError("Only a failed song whose upload still exists can be retried.")
        song.processing_status = ProcessingStatus.queued
        song.failure_code = song.failure_detail = None
        audit.record(
            self._session,
            actor,
            "song.retried",
            target_type="song",
            target_id=song.id,
            target_name=song.title,
        )
        await self._session.commit()
        return await get_song(self._session, song_id, include_hidden=True)
