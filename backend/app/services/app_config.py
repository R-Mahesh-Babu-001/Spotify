"""The settings an owner changes in the admin."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import APP_NAME
from app.models import AppConfig, User
from app.schemas.admin import AppSettingsUpdate
from app.services import audit
from app.services.images import ImageService

_ROW = 1


async def get_config(session: AsyncSession) -> AppConfig:
    """The saved row, or the defaults while nobody has changed anything."""
    found = await session.get(AppConfig, _ROW)
    return found or AppConfig(
        id=_ROW, app_name=APP_NAME, allow_signups=True, maintenance_mode=False
    )


async def edit_config(session: AsyncSession) -> AppConfig:
    """The row itself, locked. The caller commits."""
    found = await session.get(AppConfig, _ROW, with_for_update=True)
    if found is None:
        found = await get_config(session)
        session.add(found)
        await session.flush()
    return found


async def update_settings(
    session: AsyncSession, images: ImageService, actor: User, changes: AppSettingsUpdate
) -> AppConfig:
    config = await edit_config(session)
    sent = changes.model_dump(exclude_unset=True)
    if "logo_id" in sent:
        config.logo_key = await images.replace(config.logo_key, sent.pop("logo_id"))
    for name, value in sent.items():
        setattr(config, name, value)
    audit.record(
        session,
        actor,
        "settings.updated",
        target_type="settings",
        target_name=", ".join(sorted(changes.model_fields_set)).replace("_", " "),
        details={name: getattr(changes, name) for name in sent},
    )
    await session.commit()
    return config
