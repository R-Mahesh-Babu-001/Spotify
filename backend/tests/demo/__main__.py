"""Fill the test database for the browser tests: `python -m tests.demo [--history-for EMAIL]`.

`--owner EMAIL` also makes that account an owner. Refuses to run unless `.env` allows test data.
"""

import argparse
import asyncio
import sys

from sqlalchemy import update

from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.db.session import create_engine, create_sessions
from app.models import Role, User
from app.storage.client import ObjectStorage
from tests.demo.seed import Seeder


async def fill(settings: Settings, history_for: str | None, owner: str | None) -> None:
    engine = create_engine(settings.database_url.get_secret_value())
    sessions = create_sessions(engine)
    try:
        if owner:
            async with sessions.begin() as session:
                await session.execute(
                    update(User).where(User.email == owner).values(role=Role.owner)
                )
        async with ObjectStorage(settings) as storage:
            await Seeder(sessions, storage, settings, print).run(history_for)
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m tests.demo")
    parser.add_argument("--history-for", metavar="EMAIL")
    parser.add_argument("--owner", metavar="EMAIL")
    arguments = parser.parse_args()
    settings = get_settings()
    configure_logging("WARNING", json_logs=False)
    if not settings.allow_test_data:
        sys.exit("ALLOW_TEST_DATA is off, so these are not test settings. Nothing was changed.")
    asyncio.run(fill(settings, arguments.history_for, arguments.owner))


if __name__ == "__main__":
    main()
