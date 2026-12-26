import asyncio
import ssl
from pathlib import Path
from typing import Any

import asyncpg
import pytest
from alembic import command
from alembic.config import Config

from app.core import pagination
from app.db import session as db
from app.media.ffmpeg import MediaError, sniff_audio, sniff_image
from app.services.search import prefix_query

NEON = (
    "postgresql://u:p@ep-x-pooler.eu.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
)


def test_neon_url_uses_verified_tls_and_no_statement_cache() -> None:
    url, options = db.engine_options(NEON)
    assert url.drivername == "postgresql+asyncpg"
    assert not url.query  # asyncpg would refuse sslmode and channel_binding
    assert options["ssl"].verify_mode is ssl.CERT_REQUIRED
    assert options["ssl"].check_hostname is True
    assert options["statement_cache_size"] == 0
    assert options["prepared_statement_cache_size"] == 0
    name = options["prepared_statement_name_func"]
    assert name() != name()


async def test_connecting_is_retried_while_neon_wakes_up(monkeypatch: pytest.MonkeyPatch) -> None:
    attempts = 0

    async def connect(*_: Any, **__: Any) -> str:
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            raise asyncpg.CannotConnectNowError
        return "connected"

    async def no_wait(_: float) -> None:
        return None

    monkeypatch.setattr(asyncpg, "connect", connect)
    monkeypatch.setattr(asyncio, "sleep", no_wait)
    assert await db.connect_with_retry() == "connected"  # type: ignore[comparison-overlap]

    attempts = -10
    with pytest.raises(asyncpg.CannotConnectNowError):
        await db.connect_with_retry()


async def test_wrong_password_is_not_retried(monkeypatch: pytest.MonkeyPatch) -> None:
    attempts = 0

    async def connect(*_: Any, **__: Any) -> None:
        nonlocal attempts
        attempts += 1
        raise asyncpg.InvalidPasswordError

    monkeypatch.setattr(asyncpg, "connect", connect)
    with pytest.raises(asyncpg.InvalidPasswordError):
        await db.connect_with_retry()
    assert attempts == 1


@pytest.mark.parametrize("cursor", ["x", "!!!!", "AAAA", "é"])
def test_broken_cursor_is_refused(cursor: str) -> None:
    with pytest.raises(pagination.InvalidCursorError):
        pagination.decode_cursor(cursor)


def test_search_input_cannot_change_the_query() -> None:
    assert prefix_query("paper sat") == "'paper':* & 'sat':*"
    assert prefix_query("a' | !b") == "'a':* & '|':* & '!b':*"


@pytest.mark.parametrize(
    "content", [b"", b"#EXTM3U\nhttp://evil", b"MZ\x90\x00", b"<svg>", b"ffconcat version 1.0"]
)
def test_unknown_files_are_refused(tmp_path: Path, content: bytes) -> None:
    file = tmp_path / "song.mp3"
    file.write_bytes(content)
    with pytest.raises(MediaError):
        sniff_audio(file)
    with pytest.raises(MediaError):
        sniff_image(file)


@pytest.mark.integration
def test_migrations_match_the_models(database_url: str) -> None:
    config = Config("alembic.ini")
    config.attributes["database_url"] = database_url
    command.check(config)
