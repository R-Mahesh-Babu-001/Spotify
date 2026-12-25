"""Back up and restore the database with PostgreSQL's own tools."""

import os
import subprocess
from datetime import UTC, datetime
from pathlib import Path

import certifi
from sqlalchemy import make_url, text

from app.db.session import create_engine

# Logins and counters. Left out, so a stolen backup cannot be used to log in as somebody.
_WITHOUT_DATA = ("sessions", "password_reset_tokens", "rate_limits")


class BackupError(Exception):
    pass


def connection_environment(url: str) -> dict[str, str]:
    """The connection as variables: arguments could be read by other programs on this computer."""
    parts = make_url(url)
    encrypted = parts.query.get("sslmode") != "disable"
    values = {
        "PGHOST": parts.host,
        "PGPORT": str(parts.port or 5432),
        "PGUSER": parts.username,
        "PGPASSWORD": parts.password,
        "PGDATABASE": parts.database,
        "PGSSLMODE": "verify-full" if encrypted else "disable",
        "PGSSLROOTCERT": certifi.where(),
        "PGCONNECT_TIMEOUT": "20",
    }
    return {name: value for name, value in values.items() if value}


def _run(program: str, *arguments: str, url: str | None = None) -> str:
    environment = os.environ | (connection_environment(url) if url else {})
    try:
        done = subprocess.run(  # noqa: S603 - no shell, and the program comes from our settings
            [program, *arguments], env=environment, capture_output=True, text=True, check=False
        )
    except OSError as error:
        msg = (
            f"{program} was not found. Install PostgreSQL's command line tools, "
            "or set PG_DUMP_PATH and PG_RESTORE_PATH."
        )
        raise BackupError(msg) from error
    if done.returncode:
        lines = done.stderr.strip().splitlines() or ["no message"]
        raise BackupError(f"{Path(program).stem} failed: {lines[0]}")
    return done.stdout


def back_up(url: str, folder: Path, *, pg_dump: str, pg_restore: str) -> Path:
    """Write a backup, and keep it only when it can be read again."""
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"mahesh-music-{datetime.now(UTC):%Y%m%d-%H%M%S}.dump"
    unfinished = target.with_suffix(".unfinished")
    try:
        _run(
            pg_dump, "--format=custom", "--no-owner", "--no-privileges", "--no-comments",
            *(f"--exclude-table-data={table}" for table in _WITHOUT_DATA),
            f"--file={unfinished}", url=url,
        )  # fmt: skip
        if "TABLE DATA public songs" not in _run(pg_restore, "--list", str(unfinished)):
            raise BackupError("The backup has no songs table, so it was not kept.")
        unfinished.replace(target)
    finally:
        unfinished.unlink(missing_ok=True)
    return target


async def _is_empty(url: str) -> bool:
    engine = create_engine(url)
    try:
        async with engine.connect() as connection:
            query = text("SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")
            return not await connection.scalar(query)
    finally:
        await engine.dispose()


async def restore(url: str, file: Path, *, pg_restore: str) -> dict[str, int]:
    """Fill an empty database, completely or not at all. Returns how much is in it."""
    if not await _is_empty(url):
        raise BackupError("RESTORE_DATABASE_URL already has tables. Use a new, empty database.")
    _run(
        pg_restore, "--no-owner", "--no-privileges", "--no-comments", "--exit-on-error",
        "--single-transaction", f"--dbname={make_url(url).database}", str(file), url=url,
    )  # fmt: skip
    engine = create_engine(url)
    try:
        async with engine.connect() as connection:
            return {
                table: await connection.scalar(text(f"SELECT count(*) FROM {table}")) or 0  # noqa: S608
                for table in ("users", "songs", "playlists", "play_events")
            }
    finally:
        await engine.dispose()
