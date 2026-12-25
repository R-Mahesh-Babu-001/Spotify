"""Pictures for artists, albums, playlists, banners and notifications."""

import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, ConflictError, NotFoundError
from app.media.ffmpeg import Ffmpeg, MediaError
from app.models import Image, User
from app.schemas.admin import ImageUpload, ImageUploadStarted
from app.schemas.songs import MAX_ARTWORK_BYTES, SignedUpload
from app.services import audit
from app.services.songs import queue_deletions
from app.storage import keys
from app.storage.client import ObjectStorage, ObjectTooLargeError

_WIDE = (1280, 720)


class InvalidImageError(AppError):
    code = "invalid_image"


class ImageService:
    def __init__(self, session: AsyncSession, storage: ObjectStorage, settings: Settings) -> None:
        self._session = session
        self._storage = storage
        self._settings = settings

    async def start(self, actor: User, body: ImageUpload) -> ImageUploadStarted:
        image = Image(content_type=body.content_type, source_bytes=body.size_bytes)
        self._session.add(image)
        await self._session.flush()
        audit.record(
            self._session, actor, "image.uploaded", target_type="image", target_id=image.id
        )
        seconds = self._settings.upload_url_seconds
        url = await self._storage.signed_put(
            keys.source_image(image.id), body.content_type, body.size_bytes, seconds
        )
        await self._session.commit()
        headers = {"Content-Type": body.content_type}
        return ImageUploadStarted(
            id=image.id, upload=SignedUpload(url=url, headers=headers), expires_in=seconds
        )

    async def replace(
        self, old: str | None, image_id: UUID | None, *, wide: bool = False
    ) -> str | None:
        """Prepare the new picture and queue the old files. The caller commits."""
        prefix = await self._prepare(image_id, wide=wide) if image_id else None
        await self.drop(old)
        return prefix

    async def drop(self, prefix: str | None) -> None:
        if prefix is None:
            return
        await queue_deletions(self._session, [*keys.covers(prefix), keys.wide(prefix)])
        await self._session.execute(delete(Image).where(Image.id == UUID(prefix.split("/")[1])))

    async def _prepare(self, image_id: UUID, *, wide: bool) -> str:
        image = await self._session.get(Image, image_id, with_for_update=True)
        if image is None:
            raise NotFoundError("This picture does not exist. Upload it again.")
        if image.stored_bytes is not None:
            raise ConflictError("This picture is already used. Upload it again.")
        source_key, prefix = keys.source_image(image_id), keys.cover_prefix(image_id)
        if await self._storage.head(source_key) is None:
            raise InvalidImageError("The picture has not arrived. Upload it again.")
        targets = (
            {_WIDE: keys.wide(prefix)}
            if wide
            else {(size, size): keys.cover(prefix, size) for size in keys.COVER_SIZES.values()}
        )
        with TemporaryDirectory(prefix="lowtide-", ignore_cleanup_errors=True) as folder:
            source = Path(folder) / "source"
            files = {size: Path(folder) / f"{size[0]}.webp" for size in targets}
            try:
                await self._storage.download(source_key, source, MAX_ARTWORK_BYTES)
                await asyncio.to_thread(Ffmpeg(self._settings).resize_image, source, files)
            except (MediaError, ObjectTooLargeError) as error:
                raise InvalidImageError("This is not a usable JPEG, PNG or WebP image.") from error
            image.stored_bytes = 0
            for size, key in targets.items():
                image.stored_bytes += await self._storage.upload(files[size], key, "image/webp")
        await queue_deletions(self._session, [source_key])
        return prefix
