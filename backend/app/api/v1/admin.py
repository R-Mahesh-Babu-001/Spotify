"""Admin endpoints. Every one names the role it needs; a test calls each without it."""

from uuid import UUID

from fastapi import APIRouter

from app.api.deps import (
    AppSettings,
    Cursor,
    Db,
    Editor,
    Limiter,
    Owner,
    PageSize,
    Present,
    Processor,
    Uploads,
    Viewer,
)
from app.core.pagination import Page
from app.models import ProcessingStatus, PublishStatus
from app.schemas.auth import RoleUpdate, UserOut
from app.schemas.songs import (
    AdminSongOut,
    SongUpdate,
    SongUpload,
    SongUploadStarted,
    StorageReport,
)
from app.services import rate_limit
from app.services import songs as service
from app.services.uploads import storage_report
from app.services.users import change_role

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/songs", operation_id="adminListSongs")
async def list_songs(
    _: Viewer,
    session: Db,
    present: Present,
    publish_status: PublishStatus | None = None,
    processing_status: ProcessingStatus | None = None,
    cursor: Cursor = None,
    limit: PageSize = 30,
) -> Page[AdminSongOut]:
    songs, following = await service.list_all_songs(
        session,
        publish_status=publish_status,
        processing_status=processing_status,
        cursor=cursor,
        limit=limit,
    )
    return Page(items=[await present.admin_song(song) for song in songs], next_cursor=following)


@router.post("/songs", operation_id="startSongUpload", status_code=201)
async def start_upload(
    user: Editor,
    body: SongUpload,
    uploads: Uploads,
    present: Present,
    limiter: Limiter,
    settings: AppSettings,
) -> SongUploadStarted:
    """Create the song and get signed links. Then PUT the files, then call `complete`."""
    await limiter.hit(rate_limit.UPLOAD_PER_USER, str(user.id))
    song, audio, artwork = await uploads.start(user, body)
    return SongUploadStarted(
        song=await present.admin_song(song),
        audio=audio,
        artwork=artwork,
        expires_in=settings.upload_url_seconds,
    )


@router.post("/songs/{song_id}/complete", operation_id="completeSongUpload", status_code=202)
async def complete_upload(
    _: Editor, song_id: UUID, uploads: Uploads, present: Present, processor: Processor
) -> AdminSongOut:
    """Start processing. Read the song again to see when it is ready or failed."""
    song = await uploads.complete(song_id)
    processor.start(song.id)
    return await present.admin_song(song)


@router.post("/songs/{song_id}/retry", operation_id="retrySong", status_code=202)
async def retry(
    _: Editor, song_id: UUID, uploads: Uploads, present: Present, processor: Processor
) -> AdminSongOut:
    song = await uploads.retry(song_id)
    processor.start(song.id)
    return await present.admin_song(song)


@router.get("/songs/{song_id}", operation_id="adminGetSong")
async def get_song(_: Viewer, session: Db, present: Present, song_id: UUID) -> AdminSongOut:
    return await present.admin_song(await service.get_song(session, song_id, include_hidden=True))


@router.patch("/songs/{song_id}", operation_id="updateSong")
async def update_song(
    user: Editor, session: Db, present: Present, song_id: UUID, body: SongUpdate
) -> AdminSongOut:
    return await present.admin_song(await service.update_song(session, user, song_id, body))


@router.delete("/songs/{song_id}", operation_id="deleteSong", status_code=204)
async def delete_song(user: Editor, session: Db, processor: Processor, song_id: UUID) -> None:
    await service.delete_song(session, user, song_id)
    processor.delete_files()


@router.get("/storage", operation_id="getStorage")
async def storage(_: Viewer, session: Db, settings: AppSettings) -> StorageReport:
    return await storage_report(session, settings)


@router.patch("/users/{user_id}/role", operation_id="changeRole")
async def update_role(user: Owner, session: Db, user_id: UUID, body: RoleUpdate) -> UserOut:
    return UserOut.model_validate(await change_role(session, user, user_id, body.role))
