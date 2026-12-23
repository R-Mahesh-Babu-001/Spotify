"""Run against real services: `uv run pytest -m integration`."""

import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.db.session import create_engine
from app.main import create_app
from app.storage.client import ObjectStorage

pytestmark = pytest.mark.integration


def test_migrations_match_the_models() -> None:
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    command.check(config)


async def test_search_extensions_are_installed() -> None:
    engine = create_engine(get_settings())
    async with engine.connect() as connection:
        rows = await connection.execute(text("SELECT extname FROM pg_extension"))
        assert {"citext", "pg_trgm"} <= set(rows.scalars())
    await engine.dispose()


async def test_bucket_setup_is_repeatable_and_api_becomes_ready() -> None:
    settings: Settings = get_settings()
    storage = ObjectStorage(settings)
    await storage.prepare_bucket()
    await storage.prepare_bucket()

    app: FastAPI = create_app(settings)
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http,
    ):
        response = await http.get("/ready")
    assert response.json()["ready"] is True, response.text
