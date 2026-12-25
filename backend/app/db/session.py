"""Database engine for Neon: verified TLS, transaction pooling and cold starts."""

import asyncio
import ssl
from typing import Any
from uuid import uuid4

import asyncpg
import certifi
import structlog
from sqlalchemy import URL, make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

CONNECT_TIMEOUT_SECONDS = 10
CONNECT_ATTEMPTS = 3
_RETRYABLE = (
    OSError,
    TimeoutError,
    asyncpg.CannotConnectNowError,
    asyncpg.ConnectionDoesNotExistError,
    asyncpg.TooManyConnectionsError,
)

type Sessions = async_sessionmaker[AsyncSession]

log = structlog.stdlib.get_logger("app.db")


async def connect_with_retry(*args: Any, **kwargs: Any) -> asyncpg.Connection:  # noqa: ANN401
    """Connect again if Neon is still waking up. Only connecting is retried, never a query."""
    for attempt in range(1, CONNECT_ATTEMPTS + 1):
        try:
            return await asyncpg.connect(*args, **kwargs)
        except _RETRYABLE as error:
            if attempt == CONNECT_ATTEMPTS:
                raise
            log.warning("database_connect_retry", attempt=attempt, error=type(error).__name__)
            await asyncio.sleep(0.5 * 2 ** (attempt - 1))
    raise AssertionError  # unreachable


def engine_options(raw_url: str) -> tuple[URL, dict[str, Any]]:
    """Turn a Neon connection string into an asyncpg URL and connection arguments."""
    url = make_url(raw_url)
    # asyncpg does not know libpq options such as sslmode and channel_binding.
    ssl_mode = url.query.get("sslmode", "verify-full")
    tls = None if ssl_mode == "disable" else ssl.create_default_context(cafile=certifi.where())
    options: dict[str, Any] = {
        "ssl": tls or False,
        "timeout": CONNECT_TIMEOUT_SECONDS,
        "async_creator_fn": connect_with_retry,
        # The pooler gives each transaction any server connection, so no statement may be reused.
        "statement_cache_size": 0,
        "prepared_statement_cache_size": 0,
        "prepared_statement_name_func": lambda: f"__lowtide_{uuid4().hex}__",
    }
    return url.set(drivername="postgresql+asyncpg", query={}), options


def create_engine(raw_url: str) -> AsyncEngine:
    url, options = engine_options(raw_url)
    return create_async_engine(
        url,
        connect_args=options,
        pool_size=5,
        max_overflow=5,
        pool_pre_ping=True,
        pool_recycle=280,  # Neon suspends after 5 idle minutes and drops its connections.
        hide_parameters=True,  # Errors must not print emails or hashes.
    )


def create_sessions(engine: AsyncEngine) -> Sessions:
    return async_sessionmaker(engine, expire_on_commit=False)
