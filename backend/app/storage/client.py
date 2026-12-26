"""S3-compatible object storage. Only standard S3 calls, so any provider works."""

import asyncio
import time
from contextlib import AsyncExitStack
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Self

import aioboto3
import structlog
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import Settings

IMAGE_URL_SECONDS = 7200
_IMAGE_URL_REUSE_SECONDS = 3600
_MAX_CACHED_URLS = 5000


log = structlog.stdlib.get_logger("app.storage")


class ObjectTooLargeError(Exception):
    pass


class StorageRefusedError(Exception):
    """Storage cannot be used at all, nearly always because of wrong keys."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True)
class StoredObject:
    size: int
    content_type: str


class ObjectStorage:
    """Open it once with `async with` and share it: clients are costly to create."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._bucket = settings.s3_bucket
        self._stack = AsyncExitStack()
        self._s3: Any = None
        self._signer: Any = None
        self._image_urls: dict[str, tuple[float, str]] = {}

    def _client(self, endpoint: str) -> Any:  # noqa: ANN401 - the SDK has no types
        return aioboto3.Session().client(
            "s3",
            endpoint_url=endpoint,
            region_name=self._settings.s3_region,
            aws_access_key_id=self._settings.s3_access_key,
            aws_secret_access_key=self._settings.s3_secret_key.get_secret_value(),
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                connect_timeout=5,
                read_timeout=60,
                retries={"max_attempts": 3, "mode": "standard"},
                # Neon and R2 support only some of the checksums that newer SDKs add by default.
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
            ),
        )

    async def __aenter__(self) -> Self:
        endpoint = self._settings.s3_endpoint_url
        public = self._settings.s3_public_endpoint_url or endpoint
        self._s3 = await self._stack.enter_async_context(self._client(endpoint))
        self._signer = (
            self._s3
            if public == endpoint
            else await self._stack.enter_async_context(self._client(public))
        )
        return self

    async def __aexit__(self, *_: object) -> None:
        await self._stack.aclose()

    async def ping(self) -> None:
        # Works with a token limited to objects; reading bucket settings would not.
        await self._s3.list_objects_v2(Bucket=self._bucket, MaxKeys=1)

    async def open_for_uploads(self, origins: list[str]) -> None:
        """Browsers report wrong keys and missing CORS rules as a lost connection, so look first."""
        try:
            await self.ping()
        except ClientError as error:
            raise StorageRefusedError(error.response["Error"].get("Code", "unknown")) from error
        except BotoCoreError as error:
            raise StorageRefusedError(type(error).__name__) from error
        try:
            await self.allow_origins(origins)
        except ClientError as error:
            # Some keys may only read and write files. Then the rules are set by hand.
            log.warning("storage_rules_not_set", reason=error.response["Error"].get("Code"))

    async def signed_get(self, key: str, seconds: int) -> str:
        url: str = await self._signer.generate_presigned_url(
            "get_object", Params={"Bucket": self._bucket, "Key": key}, ExpiresIn=seconds
        )
        return url

    async def signed_image(self, key: str) -> str:
        """The same link for an hour, so browsers can cache the picture."""
        now = time.monotonic()
        cached = self._image_urls.get(key)
        if cached and now - cached[0] < _IMAGE_URL_REUSE_SECONDS:
            return cached[1]
        if len(self._image_urls) >= _MAX_CACHED_URLS:
            self._image_urls.clear()
        url = await self.signed_get(key, IMAGE_URL_SECONDS)
        self._image_urls[key] = (now, url)
        return url

    async def signed_put(self, key: str, content_type: str, size: int, seconds: int) -> str:
        # Type and size are part of the signature: storage refuses anything else.
        url: str = await self._signer.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self._bucket,
                "Key": key,
                "ContentType": content_type,
                "ContentLength": size,
            },
            ExpiresIn=seconds,
        )
        return url

    async def head(self, key: str) -> StoredObject | None:
        try:
            response = await self._s3.head_object(Bucket=self._bucket, Key=key)
        except ClientError as error:
            if error.response["ResponseMetadata"]["HTTPStatusCode"] == 404:
                return None
            raise
        return StoredObject(response["ContentLength"], response.get("ContentType", ""))

    async def download(self, key: str, target: Path, max_bytes: int) -> None:
        """Write to disk in pieces. The file is never held in memory."""
        response = await self._s3.get_object(Bucket=self._bucket, Key=key)
        body = response["Body"]
        received = 0
        try:
            with target.open("wb") as file:
                async for chunk in body.iter_chunks(1024 * 256):
                    received += len(chunk)
                    if received > max_bytes:
                        raise ObjectTooLargeError(key)
                    file.write(chunk)
        finally:
            body.close()

    async def upload(self, source: Path, key: str, content_type: str) -> int:
        """Upload a file in pieces, confirm that it arrived whole, and return its size."""
        size = (await asyncio.to_thread(source.stat)).st_size
        await self._s3.upload_file(
            str(source),
            self._bucket,
            key,
            ExtraArgs={"ContentType": content_type, "CacheControl": "private, max-age=86400"},
        )
        stored = await self.head(key)
        if stored is None or stored.size != size:
            msg = f"Upload of {key} could not be confirmed"
            raise OSError(msg)
        self._image_urls.pop(key, None)
        return size

    async def delete(self, key: str) -> None:
        """Deleting a file that does not exist is not an error."""
        await self._s3.delete_object(Bucket=self._bucket, Key=key)

    async def totals(self) -> tuple[int, int]:
        """The number of files in the bucket, and their size in bytes."""
        files = size = 0
        async for page in self._s3.get_paginator("list_objects_v2").paginate(Bucket=self._bucket):
            for item in page.get("Contents", []):
                files += 1
                size += item.get("Size", 0)
        return files, size

    async def prepare_bucket(self, origins: list[str], *, only: bool = False) -> None:
        """Let these addresses use the bucket, and create it if it does not exist."""
        try:
            await self._s3.head_bucket(Bucket=self._bucket)
        except ClientError as error:
            if error.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
                raise
            await self._s3.create_bucket(Bucket=self._bucket)
        await self.allow_origins(origins, only=only)

    async def _allowed_origins(self) -> list[str]:
        try:
            found = await self._s3.get_bucket_cors(Bucket=self._bucket)
        except ClientError as error:
            if error.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
                raise
            return []
        return [origin for rule in found["CORSRules"] for origin in rule["AllowedOrigins"]]

    async def allow_origins(self, origins: list[str], *, only: bool = False) -> None:
        """Add addresses to the CORS rules. `only` removes all others.

        The app on Render and the one on a computer share a bucket, so neither may remove the other.
        """
        now = [] if only else await self._allowed_origins()
        if not only and "*" not in now and set(origins) <= set(now):
            return
        # Neon starts with "*", which would let in every website.
        wanted = list(dict.fromkeys([*origins, *(origin for origin in now if origin != "*")]))
        await self._s3.put_bucket_cors(
            Bucket=self._bucket, CORSConfiguration={"CORSRules": cors_rules(wanted)}
        )


def cors_rules(origins: list[str]) -> list[dict[str, Any]]:
    return [
        {
            "AllowedOrigins": origins,
            "AllowedMethods": ["GET", "HEAD", "PUT"],
            "AllowedHeaders": ["Range", "Content-Type"],
            "ExposeHeaders": ["Accept-Ranges", "Content-Length", "Content-Range", "ETag"],
            "MaxAgeSeconds": 3600,
        }
    ]
