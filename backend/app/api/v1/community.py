"""What listeners get from the team, and what they can tell it."""

from fastapi import APIRouter

from app.api.deps import AppSettings, CurrentUser, Db, Limiter, Present
from app.schemas.admin import (
    Banner,
    NotificationOut,
    PublicConfig,
    RequestCreate,
    SearchMissIn,
    Unread,
)
from app.services import notifications, rate_limit, requests
from app.services.app_config import get_config
from app.services.home_manager import show_banner
from app.services.reports import record_search_miss

router = APIRouter(tags=["community"])


@router.get("/app-config", operation_id="getAppConfig")
async def app_config(session: Db, present: Present, settings: AppSettings) -> PublicConfig:
    """Needs no login: the login page uses it too."""
    config = await get_config(session)
    return PublicConfig(
        app_name=config.app_name,
        logo=await present.artwork(config.logo_key),
        allow_signups=config.allow_signups,
        maintenance_mode=config.maintenance_mode,
        sends_email=settings.sends_email,
    )


@router.get("/home/banner", operation_id="getBanner")
async def banner(_: CurrentUser, session: Db, present: Present) -> Banner | None:
    return await show_banner(session, present)


@router.get("/notifications", operation_id="getNotifications")
async def get_notifications(
    user: CurrentUser, session: Db, present: Present
) -> list[NotificationOut]:
    return await notifications.my_notifications(session, present, user)


@router.get("/notifications/unread", operation_id="getUnreadCount")
async def unread(user: CurrentUser, session: Db) -> Unread:
    return Unread(count=await notifications.count_unread(session, user))


@router.post("/notifications/read", operation_id="markNotificationsRead", status_code=204)
async def mark_read(user: CurrentUser, session: Db) -> None:
    await notifications.mark_read(session, user)


@router.post("/requests", operation_id="createRequest", status_code=204)
async def create_request(
    user: CurrentUser, session: Db, limiter: Limiter, body: RequestCreate
) -> None:
    """Ask for a song, report one, or send feedback."""
    await limiter.hit(rate_limit.REQUESTS_PER_USER, str(user.id))
    await requests.create(session, user, body)


@router.post("/search/misses", operation_id="recordSearchMiss", status_code=204)
async def search_miss(user: CurrentUser, session: Db, limiter: Limiter, body: SearchMissIn) -> None:
    """A finished search that found nothing. Who searched is not stored."""
    await limiter.hit(rate_limit.SEARCH_MISSES_PER_USER, str(user.id))
    await record_search_miss(session, body.term)
