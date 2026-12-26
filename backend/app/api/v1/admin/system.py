"""Notifications, requests and settings."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from app.api.deps import (
    AppSettings,
    Cursor,
    Db,
    Editor,
    Images,
    Owner,
    PageSize,
    Present,
    Processor,
)
from app.core.pagination import Page
from app.models import AppConfig, RequestKind, RequestStatus
from app.schemas.admin import (
    AppSettingsOut,
    AppSettingsUpdate,
    BroadcastCreate,
    BroadcastOut,
    RequestCounts,
    RequestOut,
    RequestUpdate,
)
from app.services import app_config, requests
from app.services.notifications import Broadcasts

router = APIRouter()


def _broadcasts(session: Db, images: Images) -> Broadcasts:
    return Broadcasts(session, images)


type BroadcastsDep = Annotated[Broadcasts, Depends(_broadcasts)]


@router.get("/notifications", operation_id="listBroadcasts")
async def list_broadcasts(_: Editor, broadcasts: BroadcastsDep) -> list[BroadcastOut]:
    """The last 30 days, and everything that is scheduled."""
    return await broadcasts.history()


@router.post("/notifications", operation_id="sendBroadcast", status_code=201)
async def send_broadcast(
    user: Editor, broadcasts: BroadcastsDep, processor: Processor, body: BroadcastCreate
) -> BroadcastOut:
    sent = await broadcasts.send(user, body)
    processor.delete_files()
    return sent


@router.delete("/notifications/{broadcast_id}", operation_id="cancelBroadcast", status_code=204)
async def cancel_broadcast(
    user: Editor, broadcasts: BroadcastsDep, processor: Processor, broadcast_id: UUID
) -> None:
    await broadcasts.cancel(user, broadcast_id)
    processor.delete_files()


@router.get("/requests", operation_id="listRequests")
async def list_requests(
    _: Editor,
    session: Db,
    kind: RequestKind,
    status: RequestStatus | None = None,
    cursor: Cursor = None,
    limit: PageSize = 30,
) -> Page[RequestOut]:
    items, following = await requests.page(session, kind, status, cursor, limit)
    return Page(items=items, next_cursor=following)


@router.get("/requests/count", operation_id="countRequests")
async def count_requests(_: Editor, session: Db) -> RequestCounts:
    return RequestCounts(new=await requests.count_new(session))


@router.patch("/requests/{request_id}", operation_id="updateRequest")
async def update_request(
    user: Editor, session: Db, request_id: UUID, body: RequestUpdate
) -> RequestOut:
    return await requests.update_status(session, user, request_id, body.status)


async def _show(config: AppConfig, present: Present, settings: AppSettings) -> AppSettingsOut:
    return AppSettingsOut(
        app_name=config.app_name,
        logo=await present.artwork(config.logo_key),
        allow_signups=config.allow_signups,
        maintenance_mode=config.maintenance_mode,
        sends_email=settings.sends_email,
        upload_max_mb=config.upload_max_mb or settings.upload_max_mb,
    )


@router.get("/settings", operation_id="getAppSettings")
async def get_settings(
    _: Owner, session: Db, present: Present, settings: AppSettings
) -> AppSettingsOut:
    return await _show(await app_config.get_config(session), present, settings)


@router.patch("/settings", operation_id="updateAppSettings")
async def update_settings(
    user: Owner,
    session: Db,
    present: Present,
    settings: AppSettings,
    images: Images,
    processor: Processor,
    body: AppSettingsUpdate,
) -> AppSettingsOut:
    config = await app_config.update_settings(session, images, user, body)
    processor.delete_files()
    return await _show(config, present, settings)
