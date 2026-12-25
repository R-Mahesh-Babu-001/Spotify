"""What the team decides about the Home screen."""

from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ConflictError, NotFoundError
from app.models import HomePin, HomeSection, Playlist, SectionKind, Song, User
from app.schemas.admin import (
    Banner,
    BannerSave,
    HomeSetup,
    ManagedSection,
    SectionOrder,
    SectionUpdate,
)
from app.services import audit
from app.services.app_config import edit_config, get_config
from app.services.images import ImageService
from app.services.presenter import Presenter
from app.services.songs import WITH_DETAILS

# These two are different for every listener, or show playlists.
_NOT_PINNABLE = {SectionKind.recently_played, SectionKind.made_for_you}


class NotPinnableError(AppError):
    code = "not_pinnable"


async def show_banner(session: AsyncSession, present: Presenter) -> Banner | None:
    config = await get_config(session)
    if not config.banner_title or not config.banner_image_key:
        return None
    return Banner(
        title=config.banner_title,
        image=await present.wide(config.banner_image_key),
        playlist_id=config.banner_playlist_id,
    )


class HomeManager:
    def __init__(self, session: AsyncSession, present: Presenter, images: ImageService) -> None:
        self._session = session
        self._present = present
        self._images = images

    async def setup(self) -> HomeSetup:
        rows = await self._session.scalars(select(HomeSection).order_by(HomeSection.position))
        sections = [
            ManagedSection(
                id=section.id,
                kind=section.kind,
                title=section.title,
                is_enabled=section.is_enabled,
                pinned=[
                    await self._present.song(song)
                    for song in await self._session.scalars(
                        select(Song)
                        .options(*WITH_DETAILS)
                        .join(HomePin, HomePin.song_id == Song.id)
                        .where(HomePin.section_id == section.id)
                        .order_by(HomePin.position)
                    )
                ],
            )
            for section in rows.all()
        ]
        return HomeSetup(sections=sections, banner=await show_banner(self._session, self._present))

    async def reorder(self, actor: User, body: SectionOrder) -> None:
        rows = await self._session.scalars(select(HomeSection).with_for_update())
        sections = {section.id: section for section in rows}
        if set(body.section_ids) != set(sections) or len(body.section_ids) != len(sections):
            raise ConflictError("The sections were changed somewhere else. Load them again.")
        for position, section_id in enumerate(body.section_ids):
            sections[section_id].position = position
        audit.record(self._session, actor, "home.reordered", target_type="home")
        await self._session.commit()

    async def update(self, actor: User, section_id: UUID, body: SectionUpdate) -> None:
        section = await self._session.get(HomeSection, section_id, with_for_update=True)
        if section is None:
            raise NotFoundError("This section does not exist any more.")
        if body.title is not None:
            section.title = body.title
        if body.is_enabled is not None:
            section.is_enabled = body.is_enabled
        if body.pinned_ids is not None:
            await self._pin(section, list(dict.fromkeys(body.pinned_ids)))
        audit.record(
            self._session,
            actor,
            "home.section_updated",
            target_type="home",
            target_id=section.id,
            target_name=section.title,
            details={"fields": sorted(body.model_fields_set)},
        )
        await self._session.commit()

    async def _pin(self, section: HomeSection, song_ids: list[UUID]) -> None:
        if section.kind in _NOT_PINNABLE and song_ids:
            raise NotPinnableError("Songs cannot be pinned in this section.")
        known = set(await self._session.scalars(select(Song.id).where(Song.id.in_(song_ids))))
        await self._session.execute(delete(HomePin).where(HomePin.section_id == section.id))
        self._session.add_all(
            HomePin(section_id=section.id, song_id=song_id, position=position)
            for position, song_id in enumerate(found for found in song_ids if found in known)
        )

    async def save_banner(self, actor: User, body: BannerSave) -> None:
        config = await edit_config(self._session)
        if body.image_id:
            config.banner_image_key = await self._images.replace(
                config.banner_image_key, body.image_id, wide=True
            )
        elif config.banner_image_key is None:
            raise ConflictError("Choose a picture for the banner.")
        if body.playlist_id and not await self._session.get(Playlist, body.playlist_id):
            raise NotFoundError("This playlist does not exist any more.")
        config.banner_title, config.banner_playlist_id = body.title, body.playlist_id
        audit.record(
            self._session, actor, "banner.updated", target_type="home", target_name=body.title
        )
        await self._session.commit()

    async def remove_banner(self, actor: User) -> None:
        config = await edit_config(self._session)
        await self._images.drop(config.banner_image_key)
        audit.record(
            self._session, actor, "banner.removed", target_type="home",
            target_name=config.banner_title,
        )  # fmt: skip
        config.banner_title = config.banner_image_key = config.banner_playlist_id = None
        await self._session.commit()
