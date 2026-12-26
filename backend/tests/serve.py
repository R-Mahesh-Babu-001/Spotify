"""The API for the browser tests, on the TEST_ database and bucket: `python -m tests.serve`.

It has its own port, so it can run next to the real app. `npm run dev:test` is the web app for it.
"""

import asyncio
import sys

import uvicorn
from alembic import command
from alembic.config import Config

from app.core.config import ENV_FILE, Settings
from app.main import create_app
from app.storage.client import ObjectStorage
from tests.sandbox import API_PORT, NotATestError, app_settings


async def _prepare_bucket(settings: Settings) -> None:
    async with ObjectStorage(settings) as storage:
        await storage.prepare_bucket([settings.app_url, *settings.cors_origins])


def main() -> None:
    try:
        settings = app_settings()
    except NotATestError as error:
        sys.exit(f"Not started: {error}.")
    config = Config(ENV_FILE.parent / "alembic.ini")
    config.attributes["database_url"] = settings.database_direct_url.get_secret_value()
    command.upgrade(config, "head")
    asyncio.run(_prepare_bucket(settings))
    uvicorn.run(create_app(settings), host="127.0.0.1", port=API_PORT, access_log=False)


if __name__ == "__main__":
    main()
