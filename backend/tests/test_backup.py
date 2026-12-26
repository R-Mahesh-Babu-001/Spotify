"""A backup that was never restored is only a hope."""

import shutil
from pathlib import Path

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import make_url, text

from app.backup import BackupError, back_up, connection_environment, restore
from app.db.session import create_engine
from app.models import Role
from tests.conftest import LoginAs, program


def test_passwords_are_not_arguments() -> None:
    found = connection_environment("postgresql://u:p%40ss@db.example/main?sslmode=require")
    assert found["PGPASSWORD"] == "p@ss"
    assert found["PGSSLMODE"] == "verify-full"


@pytest.mark.integration
async def test_backup_and_restore(
    live_app: FastAPI, http: AsyncClient, login_as: LoginAs, database_url: str, tmp_path: Path
) -> None:
    pg_dump, pg_restore = program("PG_DUMP_PATH"), program("PG_RESTORE_PATH")
    if not shutil.which(pg_dump):
        pytest.skip("pg_dump is not installed")
    headers = await login_as(Role.user)
    body = {"title": "Slow Sunday", "description": None, "is_public": False}
    assert (await http.post("/api/v1/playlists", json=body, headers=headers)).is_success

    file = back_up(database_url, tmp_path, pg_dump=pg_dump, pg_restore=pg_restore)
    with pytest.raises(BackupError, match="already has tables"):
        await restore(database_url, file, pg_restore=pg_restore)

    name = f"{make_url(database_url).database}_restored"
    empty = make_url(database_url).set(database=name).render_as_string(hide_password=False)
    engine = create_engine(database_url)
    try:
        async with engine.connect() as raw:
            connection = await raw.execution_options(isolation_level="AUTOCOMMIT")
            await connection.execute(text(f'DROP DATABASE IF EXISTS "{name}"'))
            await connection.execute(text(f'CREATE DATABASE "{name}"'))
            amounts = await restore(empty, file, pg_restore=pg_restore)
            assert (amounts["users"], amounts["playlists"]) == (1, 1)
            copy = create_engine(empty)
            async with copy.connect() as restored:
                assert await restored.scalar(text("SELECT count(*) FROM sessions")) == 0
                assert await restored.scalar(text("SELECT count(*) FROM alembic_version")) == 1
            await copy.dispose()
            await connection.execute(text(f'DROP DATABASE "{name}"'))
    finally:
        await engine.dispose()
