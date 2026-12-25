from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.deps import (
    AppSettings,
    Cursor,
    Db,
    Editor,
    Images,
    Limiter,
    PageSize,
    Present,
    Processor,
    Uploads,
    Viewer,
)
from app.core.pagination import CountedPage
from app.models import ProcessingStatus, PublishStatus, Song
from app.schemas.admin import BulkAction, BulkChange, Changed, SongSort
from app.schemas.songs import (
    AdminSongOut,
    AudioUpload,
    SongUpdate,
    SongUpload,
    SongUploadStarted,
    StorageReport,
)
from app.services import rate_limit
from app.services import songs as service
from app.services.uploads import storage_report

router = APIRouter()


async def _show(session: Db, present: Present, song: Song) -> AdminSongOut:
    return (await service.admin_songs(session, present, [song]))[0]


@router.get("/songs", operation_id="adminListSongs")
async def list_songs(
    _: Viewer,
    session: Db,
    present: Present,
    q: Annotated[str | None, Query(max_length=100)] = None,
    publish_status: PublishStatus | None = None,
    processing_status: ProcessingStatus | None = None,
    sort: SongSort = SongSort.newest,
    cursor: Cursor = None,
    limit: PageSize = 30,
) -> CountedPage[AdminSongOut]:
    songs, following, total = await service.list_all_songs(
        session,
        search=q,
        publish_status=publish_status,
        processing_status=processing_status,
        sort=sort,
        cursor=cursor,
        limit=limit,
    )
    items = await service.admin_songs(session, present, songs)
    return CountedPage(items=items, next_cursor=following, total=total)


@router.post("/songs", operation_id="startSongUpload", status_code=201)
async def start_upload(
    user: Editor,
    body: SongUpload,
    session: Db,
    uploads: Uploads,
    present: Present,
    processor: Processor,
    limiter: Limiter,
    settings: AppSettings,
) -> SongUploadStarted:
    """Create the song and get signed links. Then PUT the files, then call `complete`."""
    await limiter.hit(rate_limit.UPLOAD_PER_USER, str(user.id))
    processor.tidy()  # First, because abandoned uploads count towards the limit.
    song, audio, artwork = await uploads.start(user, body)
    return SongUploadStarted(
        song=await _show(session, present, song),
        audio=audio,
        artwork=artwork,
        expires_in=settings.upload_url_seconds,
    )


@router.post("/songs/bulk", operation_id="bulkChangeSongs")
async def bulk_change(user: Editor, session: Db, processor: Processor, body: BulkChange) -> Changed:
    changed = await service.bulk_change(session, user, body.song_ids, body.action)
    if body.action is BulkAction.delete:
        processor.delete_files()
    return Changed(changed=changed)


@router.post("/songs/{song_id}/audio", operation_id="replaceSongAudio", status_code=201)
async def replace_audio(
    user: Editor,
    song_id: UUID,
    body: AudioUpload,
    session: Db,
    uploads: Uploads,
    present: Present,
    processor: Processor,
    limiter: Limiter,
    settings: AppSettings,
) -> SongUploadStarted:
    """PUT the new file, then call `complete`. The old audio plays until the new one is ready."""
    await limiter.hit(rate_limit.UPLOAD_PER_USER, str(user.id))
    processor.tidy()  # First, because abandoned uploads count towards the limit.
    song, audio = await uploads.replace_audio(user, song_id, body)
    return SongUploadStarted(
        song=await _show(session, present, song),
        audio=audio,
        artwork=None,
        expires_in=settings.upload_url_seconds,
    )


@router.post("/songs/{song_id}/complete", operation_id="completeSongUpload", status_code=202)
async def complete_upload(
    _: Editor, song_id: UUID, session: Db, uploads: Uploads, present: Present, processor: Processor
) -> AdminSongOut:
    """Start processing. Read the song again to see when it is ready or failed."""
    try:
        song = await uploads.complete(song_id)
    finally:
        # Also when the answer of the database got lost. It starts only songs that are waiting.
        processor.start(song_id)
    return await _show(session, present, song)


@router.post("/songs/{song_id}/retry", operation_id="retrySong", status_code=202)
async def retry(
    user: Editor,
    song_id: UUID,
    session: Db,
    uploads: Uploads,
    present: Present,
    processor: Processor,
) -> AdminSongOut:
    try:
        song = await uploads.retry(user, song_id)
    finally:
        # Also when the answer of the database got lost. It starts only songs that are waiting.
        processor.start(song_id)
    return await _show(session, present, song)


@router.get("/songs/{song_id}", operation_id="adminGetSong")
async def get_song(_: Viewer, session: Db, present: Present, song_id: UUID) -> AdminSongOut:
    song = await service.get_song(session, song_id, include_hidden=True)
    return await _show(session, present, song)


@router.patch("/songs/{song_id}", operation_id="updateSong")
async def update_song(
    user: Editor,
    session: Db,
    present: Present,
    images: Images,
    processor: Processor,
    song_id: UUID,
    body: SongUpdate,
) -> AdminSongOut:
    artwork = None
    if "image_id" in body.model_fields_set:
        song = await service.get_song(session, song_id, include_hidden=True)
        artwork = await images.replace(song.artwork_key, body.image_id)
    song = await service.update_song(session, user, song_id, body, artwork)
    processor.delete_files()
    return await _show(session, present, song)


@router.delete("/songs/{song_id}", operation_id="deleteSong", status_code=204)
async def delete_song(user: Editor, session: Db, processor: Processor, song_id: UUID) -> None:
    await service.delete_song(session, user, song_id)
    processor.delete_files()


@router.get("/storage", operation_id="getStorage")
async def storage(_: Viewer, session: Db, settings: AppSettings) -> StorageReport:
    return await storage_report(session, settings)
