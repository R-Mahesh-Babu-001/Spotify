"""Prepare object storage: `python -m app.storage.prepare`."""

import asyncio

import structlog

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.storage.client import ObjectStorage


async def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level, json_logs=settings.environment == "production")
    await ObjectStorage(settings).prepare_bucket()
    structlog.stdlib.get_logger("app.storage").info("bucket_ready", bucket=settings.s3_bucket)


if __name__ == "__main__":
    asyncio.run(main())
