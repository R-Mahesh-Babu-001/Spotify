"""Turns an uploaded file into a playable song. Safe to run again after any failure."""

import asyncio
import hashlib
from collections.abc import Awaitable, Callable, Coroutine
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from itertools import chain, count, repeat
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID

import structlog
from sqlalchemy import ColumnElement, and_, delete, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import Sessions
from app.media.ffmpeg import Ffmpeg, MediaError
from app.models import Album, Image, ProcessingStatus, RateLimit, Song, StorageDeletion
from app.schemas.songs import MAX_ARTWORK_BYTES
from app.services.songs import file_keys, queue_deletions, upload_keys
from app.storage import keys
from app.storage.client import ObjectStorage, ObjectTooLargeError

# A song "processing" for longer than this belongs to a server that stopped.
TIME_LIMIT = timedelta(minutes=30)
_ABANDONED_AFTER = timedelta(hours=24)
_TIDY_EVERY = timedelta(hours=1)
# Seconds. The database can be away for a moment, for example while Neon wakes up.
_SAVE_AGAIN_AFTER = (1, 5, 15, 45)
# Seconds between looks for songs that were left behind. The last one repeats until none is left.
_LOOK_AGAIN_AFTER = (60, 300, 1860)
_DUPLICATE = "This file is already in the catalog."

log = structlog.stdlib.get_logger("app.processing")


class DuplicateSongError(MediaError):
    pass


@dataclass(frozen=True)
class _Job:
    song_id: UUID
    album_id: UUID | None
    album_has_artwork: bool
    source_key: str
    artwork_source_key: str | None
    source_bytes: int
    # Not None: the song already plays, and only its audio changes.
    audio_key: str | None

    @property
    def version(self) -> str | None:
        return keys.version_of_upload(self.source_key)


@dataclass(frozen=True)
class _Result:
    sha256: str
    duration_ms: int
    high_quality: bool
    cover_prefix: str | None
    audio_bytes: int
    cover_bytes: int
    # The size of the audio that this one replaces.
    replaced_bytes: int


def _sha256(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


class SongProcessor:
    def __init__(self, sessions: Sessions, storage: ObjectStorage, settings: Settings) -> None:
        self._sessions = sessions
        self._storage = storage
        self._settings = settings
        self._ffmpeg = Ffmpeg(settings)
        self._slot = asyncio.Semaphore(1)  # FFmpeg already uses every processor core.
        self._tasks: set[asyncio.Task[None]] = set()
        self._recovering = False
        self._tidied_at: datetime | None = None
        # Songs that this server could not finish, because the database stayed away.
        self._left_behind: set[UUID] = set()

    def start(self, song_id: UUID) -> None:
        self._spawn(self.process(song_id))

    def start_recovery(self, *, at_once: bool = True) -> None:
        if not self._recovering:
            self._recovering = True
            self._spawn(self._recover((0, *_LOOK_AGAIN_AFTER) if at_once else _LOOK_AGAIN_AFTER))

    def tidy(self) -> None:
        """Clean up at most once an hour, when somebody uploads. An idle server lets Neon sleep."""
        now = datetime.now(UTC)
        if self._tidied_at is None or now - self._tidied_at >= _TIDY_EVERY:
            self._tidied_at = now
            self._spawn(self._tidy())

    async def _tidy(self) -> None:
        try:
            await self.clean_up()
        except Exception:
            self._tidied_at = None  # The next upload tries again.
            log.exception("clean_up_failed")

    def delete_files(self) -> None:
        self._spawn(self.run_deletions())

    def _spawn(self, work: Coroutine[None, None, None]) -> None:
        task = asyncio.create_task(work)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def wait(self) -> None:
        """Wait until all started work is done."""
        while self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)

    async def close(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)

    async def _recover(self, delays: tuple[float, ...]) -> None:
        """Continue songs that a stopped server or a lost database left behind, until none is left.

        It always looks twice: an old server can still give back a song while this one starts.
        """
        try:
            for look, delay in zip(count(1), chain(delays, repeat(delays[-1])), strict=False):
                await asyncio.sleep(delay)
                try:
                    await self.clean_up()
                    for song_id in list(self._left_behind):
                        await self._requeue(song_id)
                        self._left_behind.discard(song_id)
                    for song_id in await self._unfinished():
                        await self.process(song_id)
                    if look > 1 and not await self._is_busy():
                        return
                except Exception:
                    log.exception("recovery_failed")
        finally:
            self._recovering = False

    async def _unfinished(self) -> list[UUID]:
        stale = datetime.now(UTC) - TIME_LIMIT
        async with self._sessions() as session:
            rows = await session.scalars(select(Song.id).where(self._claimable(stale)))
            return list(rows)

    async def _is_busy(self) -> bool:
        busy = Song.processing_status.in_([ProcessingStatus.queued, ProcessingStatus.processing])
        async with self._sessions() as session:
            return await session.scalar(select(Song.id).where(busy).limit(1)) is not None

    @staticmethod
    async def _steadily[T](save: Callable[[], Awaitable[T]]) -> T:
        """Try again for a while when the database does not answer."""
        for delay in _SAVE_AGAIN_AFTER:
            try:
                return await save()
            except DuplicateSongError:
                raise
            except Exception as error:
                log.warning("saving_failed", error=type(error).__name__)
                await asyncio.sleep(delay)
        return await save()

    @staticmethod
    def _claimable(stale: datetime) -> ColumnElement[bool]:
        return or_(
            Song.processing_status == ProcessingStatus.queued,
            and_(
                Song.processing_status == ProcessingStatus.processing,
                Song.processing_started_at < stale,
            ),
        )

    async def process(self, song_id: UUID) -> None:
        async with self._slot:
            try:
                await self._process(song_id)
            except Exception:
                log.exception("song_left_behind", song_id=str(song_id))
                self._left_behind.add(song_id)
                self.start_recovery(at_once=False)
        try:
            await self.run_deletions()
        except Exception:
            log.exception("deletions_failed")  # They stay queued.

    async def _process(self, song_id: UUID) -> None:
        now = datetime.now(UTC)
        job = await self._steadily(lambda: self._claim(song_id, now))
        if job is None:
            return  # Another server has it, or it is already done.
        structlog.contextvars.bind_contextvars(song_id=str(song_id))
        try:
            async with asyncio.timeout(TIME_LIMIT.total_seconds()):
                result = await self._convert(job)
            await self._steadily(lambda: self._finish(job, result))
        except asyncio.CancelledError:
            await asyncio.shield(self._requeue(song_id))
            raise
        except DuplicateSongError as error:
            code, detail, keep = "duplicate", str(error), False
        except MediaError as error:
            code, detail, keep = "invalid_file", str(error), False
        except ObjectTooLargeError:
            code, detail, keep = "file_too_large", "The file is too large.", False
        except Exception:
            log.exception("song_processing_failed")
            code, keep = "internal_error", True
            detail = "Something went wrong on our side. Try again."
        else:
            log.info("song_ready", duration_ms=result.duration_ms, bytes=result.audio_bytes)
            return
        log.warning("song_failed", code=code)
        await self._steadily(lambda: self._fail(song_id, code, detail, keep_source=keep))

    async def _claim(self, song_id: UUID, now: datetime) -> _Job | None:
        """One statement decides who works on the song, so it is never processed twice at once."""
        # Saved a moment ago, but the answer of the database got lost.
        already_mine = and_(
            Song.processing_status == ProcessingStatus.processing, Song.processing_started_at == now
        )
        async with self._sessions.begin() as session:
            song = await session.scalar(
                update(Song)
                .where(Song.id == song_id, or_(self._claimable(now - TIME_LIMIT), already_mine))
                .values(
                    processing_status=ProcessingStatus.processing,
                    processing_started_at=now,
                    attempts=Song.attempts + 1,
                )
                .returning(Song)
            )
            if song is None or song.source_key is None:
                return None
            album = await session.get(Album, song.album_id) if song.album_id else None
            return _Job(
                song.id,
                song.album_id,
                bool(album and album.artwork_key),
                song.source_key,
                song.artwork_source_key,
                song.source_bytes or 0,
                song.audio_key,
            )

    async def _requeue(self, song_id: UUID) -> None:
        async with self._sessions.begin() as session:
            await session.execute(
                update(Song)
                .where(Song.id == song_id, Song.processing_status == ProcessingStatus.processing)
                .values(processing_status=ProcessingStatus.queued)
            )

    async def _convert(self, job: _Job) -> _Result:
        run = asyncio.to_thread
        # No database connection is held in here: this can take minutes.
        with TemporaryDirectory(prefix="lowtide-", ignore_cleanup_errors=True) as folder:
            work = Path(folder)
            source = work / "source"
            await self._storage.download(
                job.source_key, source, max(job.source_bytes, self._settings.upload_max_bytes)
            )
            sha256 = await run(_sha256, source)
            await self._reject_duplicate(job.song_id, sha256)
            info = await run(self._ffmpeg.inspect_audio, source)

            covers = await self._make_covers(job, work, source, info.demuxer, info.has_artwork)
            bitrates = [128, 256] if self._settings.audio_enable_256k else [128]
            tracks = {bitrate: work / f"{bitrate}.m4a" for bitrate in bitrates}
            duration_ms = await run(self._ffmpeg.convert_audio, source, info.demuxer, tracks)

            audio_bytes = cover_bytes = 0
            for bitrate, path in tracks.items():
                key = keys.track(job.song_id, bitrate, job.version)
                audio_bytes += await self._storage.upload(path, key, "audio/mp4")
            prefix = None
            if covers:
                # Explicit artwork belongs to the song, unless its album still has none.
                shared = job.album_id is not None and not job.album_has_artwork
                owner = job.album_id if shared and job.album_id else job.song_id
                prefix = keys.cover_prefix(owner)
                for size, path in covers.items():
                    cover_bytes += await self._storage.upload(
                        path, keys.cover(prefix, size), "image/webp"
                    )
            if self._settings.audio_keep_originals:
                original = keys.original_audio(job.song_id, job.version)
                audio_bytes += await self._storage.upload(
                    source, original, "application/octet-stream"
                )
            replaced = await self._size_of_audio(job) if job.audio_key else 0
            high = 256 in tracks
            return _Result(sha256, duration_ms, high, prefix, audio_bytes, cover_bytes, replaced)

    async def _size_of_audio(self, job: _Job) -> int:
        files = keys.audio_files(job.song_id, keys.version_of_track(job.audio_key or ""))
        found = [await self._storage.head(key) for key in files]
        return sum(file.size for file in found if file)

    async def _make_covers(
        self, job: _Job, work: Path, source: Path, demuxer: str, embedded: bool
    ) -> dict[int, Path]:
        if job.audio_key:
            return {}
        picture = work / "picture"
        if job.artwork_source_key:
            await self._storage.download(job.artwork_source_key, picture, MAX_ARTWORK_BYTES)
        elif (
            not embedded
            or job.album_has_artwork
            or not await asyncio.to_thread(self._ffmpeg.extract_artwork, source, demuxer, picture)
        ):
            return {}
        covers = {size: work / f"{size}.webp" for size in keys.COVER_SIZES.values()}
        try:
            await asyncio.to_thread(self._ffmpeg.resize_artwork, picture, covers)
        except MediaError:
            if job.artwork_source_key:
                raise
            return {}  # A damaged picture inside the tags should not stop the song.
        return covers

    async def _reject_duplicate(self, song_id: UUID, sha256: str) -> None:
        async with self._sessions() as session:
            other = await session.scalar(
                select(Song.id).where(Song.source_sha256 == sha256, Song.id != song_id)
            )
        if other:
            raise DuplicateSongError(_DUPLICATE)

    async def _finish(self, job: _Job, result: _Result) -> None:
        try:
            async with self._sessions.begin() as session:
                song = await session.get(Song, job.song_id, with_for_update=True)
                if song is None:
                    # Deleted while it was being processed: remove what was just stored.
                    await self._discard(session, job, result)
                    return
                if song.processing_status is not ProcessingStatus.processing:
                    return  # Saved already, but the answer of the database got lost.
                if song.audio_key and job.version:
                    # Nobody gets a link to the old audio from now on.
                    old = keys.audio_files(job.song_id, keys.version_of_track(song.audio_key))
                    await queue_deletions(session, old)
                song.processing_status = ProcessingStatus.ready
                song.source_sha256 = result.sha256
                song.duration_ms = result.duration_ms
                # The cover of the song stays when its audio is replaced, and still needs its space.
                song.stored_bytes = max(0, song.stored_bytes - result.replaced_bytes)
                song.stored_bytes += result.audio_bytes
                high = keys.track(job.song_id, 256, job.version)
                song.audio_key = keys.track(job.song_id, 128, job.version)
                song.audio_high_key = high if result.high_quality else None
                song.failure_code = song.failure_detail = None
                if prefix := result.cover_prefix:
                    is_own = prefix == keys.cover_prefix(job.song_id)
                    owner = song if is_own else await session.get(Album, job.album_id)
                    # Not if the album was deleted or got another picture in the meantime.
                    if owner and owner.artwork_key in {None, prefix}:
                        owner.artwork_key = prefix
                        song.stored_bytes += result.cover_bytes
                    else:
                        await queue_deletions(session, keys.covers(prefix))
                # The upload is deleted only now, after everything made from it is saved.
                sources = [job.source_key, job.artwork_source_key]
                await queue_deletions(session, [key for key in sources if key])
                song.source_key = song.artwork_source_key = None
        except IntegrityError as error:
            raise DuplicateSongError(_DUPLICATE) from error

    async def _discard(self, session: AsyncSession, job: _Job, result: _Result) -> None:
        made = [*keys.audio_files(job.song_id, job.version), job.source_key]
        if result.cover_prefix:
            album = await session.get(Album, job.album_id) if job.album_id else None
            if album is None or album.artwork_key != result.cover_prefix:
                made += keys.covers(result.cover_prefix)
        await queue_deletions(session, made)

    async def _fail(self, song_id: UUID, code: str, detail: str, *, keep_source: bool) -> None:
        async with self._sessions.begin() as session:
            song = await session.get(Song, song_id, with_for_update=True)
            if song is None:
                return
            song.processing_status = ProcessingStatus.failed
            song.failure_code, song.failure_detail = code, detail
            if not keep_source:
                # What a song already plays must survive a replacement that did not work.
                files = upload_keys(song) if song.audio_key else file_keys(song)
                await queue_deletions(session, files)
                song.source_key = song.artwork_source_key = None

    async def run_deletions(self) -> None:
        """Delete queued files. What fails stays queued for the next time."""
        async with self._sessions() as session:
            waiting = list(await session.scalars(select(StorageDeletion.key).limit(1000)))
        done = []
        for key in waiting:
            try:
                await self._storage.delete(key)
                done.append(key)
            except Exception as error:
                log.warning("file_deletion_failed", key=key, error=type(error).__name__)
        if done:
            async with self._sessions.begin() as session:
                await session.execute(delete(StorageDeletion).where(StorageDeletion.key.in_(done)))

    async def clean_up(self) -> None:
        """Remove uploads that never arrived and counters that no longer matter."""
        now = datetime.now(UTC)
        async with self._sessions.begin() as session:
            await session.execute(delete(RateLimit).where(RateLimit.expires_at < now))
            abandoned = await session.scalars(
                select(Song).where(
                    Song.processing_status == ProcessingStatus.awaiting_upload,
                    Song.updated_at < now - _ABANDONED_AFTER,
                )
            )
            for song in abandoned:
                if song.audio_key:
                    # Only a replacement never arrived. The song keeps the audio it has.
                    await queue_deletions(session, upload_keys(song))
                    song.processing_status = ProcessingStatus.ready
                    song.source_key = song.artwork_source_key = None
                    continue
                await queue_deletions(session, file_keys(song))
                await session.delete(song)
            pictures = await session.scalars(
                delete(Image)
                .where(Image.stored_bytes.is_(None), Image.created_at < now - _ABANDONED_AFTER)
                .returning(Image.id)
            )
            await queue_deletions(session, [keys.source_image(image) for image in pictures])
        await self.run_deletions()
