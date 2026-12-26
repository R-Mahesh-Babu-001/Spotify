"""Let the app's own addresses use the bucket: `python -m app.storage.prepare [--only]`.

The app does this itself when it starts. `--only` also removes every other address, such as an old
one. Then start the app again wherever else it runs, so that it adds its own.
"""

import argparse
import asyncio

from app.core.config import get_settings
from app.storage.client import ObjectStorage


async def prepare(*, only: bool) -> None:
    settings = get_settings()
    async with ObjectStorage(settings) as storage:
        await storage.prepare_bucket([settings.app_url, *settings.cors_origins], only=only)


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.storage.prepare")
    parser.add_argument("--only", action="store_true", help="remove every other address")
    asyncio.run(prepare(only=parser.parse_args().only))


if __name__ == "__main__":
    main()
