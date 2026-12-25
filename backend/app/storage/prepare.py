"""Let only the app's own address use the bucket: `python -m app.storage.prepare`.

Run it again when APP_URL changes. Neon has no page for these rules, and at first allows every
website.
"""

import asyncio

from app.core.config import get_settings
from app.storage.client import ObjectStorage


async def main() -> None:
    settings = get_settings()
    async with ObjectStorage(settings) as storage:
        await storage.prepare_bucket([settings.app_url, *settings.cors_origins])


if __name__ == "__main__":
    asyncio.run(main())
