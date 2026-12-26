import asyncio
import os

from alembic import context
from sqlalchemy import Connection

import app.models  # noqa: F401 - registers the tables
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import create_engine

target_metadata = Base.metadata


def run_offline() -> None:
    context.configure(
        dialect_name="postgresql",
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def _run(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def run_online() -> None:
    # Tests pass their own database. Everything else uses the direct, unpooled connection.
    url = context.config.attributes.get("database_url")
    # A server that has the address as a variable needs no other setting to update its tables.
    url = url or os.environ.get("DATABASE_DIRECT_URL")
    engine = create_engine(url or get_settings().database_direct_url.get_secret_value())
    async with engine.connect() as connection:
        await connection.run_sync(_run)
    await engine.dispose()


if context.is_offline_mode():
    run_offline()
else:
    asyncio.run(run_online())
