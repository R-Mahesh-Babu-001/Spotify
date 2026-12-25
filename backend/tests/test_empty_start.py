"""A new database has no content, only what the app needs to work."""

import asyncio

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text

from app.db.base import Base
from app.db.session import create_engine
from tests.conftest import BACKEND

pytestmark = pytest.mark.integration


def _migrate(url: str) -> None:
    config = Config(BACKEND / "alembic.ini")
    config.attributes["database_url"] = url
    command.downgrade(config, "base")
    command.upgrade(config, "head")


async def test_migrations_leave_only_the_home_sections(database_url: str) -> None:
    await asyncio.to_thread(_migrate, database_url)
    engine = create_engine(database_url)
    async with engine.connect() as connection:
        counts = {
            table.name: await connection.scalar(text(f"SELECT count(*) FROM {table.name}"))  # noqa: S608
            for table in Base.metadata.sorted_tables
        }
        kinds = await connection.scalars(text("SELECT kind FROM home_sections ORDER BY position"))
        assert list(kinds) == ["recently_played", "made_for_you", "trending", "new_releases"]
    await engine.dispose()
    assert {name: rows for name, rows in counts.items() if rows} == {"home_sections": 4}
