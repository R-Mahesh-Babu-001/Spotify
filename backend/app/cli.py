"""Commands: `python -m app.cli --help`."""

import argparse
import asyncio
import getpass
import json
import sys
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
from pydantic import SecretStr, ValidationError
from sqlalchemy import func, select, text

from app.backup import BackupError, back_up, restore
from app.core import security
from app.core.config import ENV_FILE, Settings, get_settings
from app.core.logging import configure_logging
from app.db.base import Base
from app.db.session import Sessions, create_engine, create_sessions
from app.models import Role, User
from app.schemas.auth import SignupRequest
from app.services import audit
from app.storage.client import ObjectStorage, cors_rules


class CommandError(Exception):
    """Shown to the person at the terminal, without a traceback."""


@asynccontextmanager
async def database(settings: Settings) -> AsyncGenerator[Sessions]:
    engine = create_engine(settings.database_url.get_secret_value())
    try:
        yield create_sessions(engine)
    finally:
        await engine.dispose()


async def make_owner(
    sessions: Sessions, email: str, display_name: str, password: SecretStr
) -> User:
    try:
        request = SignupRequest(email=email, display_name=display_name, password=password)
    except ValidationError as error:
        # Only the messages: the error itself could contain the password.
        raise CommandError("; ".join(item["msg"] for item in error.errors())) from None
    password_hash = await security.hash_password(request.password.get_secret_value())
    async with sessions.begin() as session:
        # Two people running this at once must not both succeed.
        await session.execute(text("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE"))
        if await session.scalar(select(User.id).where(User.role == Role.owner).limit(1)):
            raise CommandError("There is already an owner. Owners can add others in the admin.")
        if await session.scalar(select(User.id).where(User.email == request.email)):
            raise CommandError("An account with this email already exists. Use another email.")
        user = User(
            email=request.email,
            display_name=request.display_name,
            password_hash=password_hash,
            role=Role.owner,
        )
        session.add(user)
        await session.flush()
        audit.record(
            session,
            user,
            "owner.created",
            target_type="user",
            target_id=user.id,
            target_name=user.display_name,
        )
    return user


async def create_owner(settings: Settings) -> None:
    if not sys.stdin.isatty():
        raise CommandError("Run this in a terminal: it asks for a password.")
    email = input("Email: ").strip()
    display_name = input("Name: ").strip()
    password = getpass.getpass("Password (at least 10 characters, not shown): ")
    if getpass.getpass("Password again: ") != password:
        raise CommandError("The passwords are different. Nothing was created.")
    async with database(settings) as sessions:
        user = await make_owner(sessions, email, display_name, SecretStr(password))
    print(f"{user.display_name} is now the owner of the app.")


async def check(settings: Settings) -> None:
    """Test the database, storage, CORS and FFmpeg the way the app uses them."""
    failures = 0

    def report(name: str, problem: str | None) -> None:
        nonlocal failures
        failures += problem is not None
        print(f"  {'FAIL' if problem else 'ok  '}  {name}{f': {problem}' if problem else ''}")

    urls = {
        "DATABASE_URL": settings.database_url,
        "DATABASE_DIRECT_URL": settings.database_direct_url,
    }
    if settings.test_database_url:
        urls["TEST_DATABASE_URL"] = settings.test_database_url
    for name, url in urls.items():
        try:
            engine = create_engine(url.get_secret_value())
            async with engine.connect() as connection:
                await connection.execute(text("SELECT 1"))
            await engine.dispose()
            report(name, None)
        except Exception as error:
            # The type only: messages can contain the address or the user name.
            report(name, f"could not connect ({type(error).__name__})")

    key = "test/setup-check.txt"
    body = b"0123456789"
    try:
        async with ObjectStorage(settings) as storage, httpx.AsyncClient(timeout=20) as http:
            put_url = await storage.signed_put(key, "audio/mpeg", len(body), 300)
            headers = {"Content-Type": "audio/mpeg", "Origin": settings.app_url}

            async def may_upload(origin: str) -> bool:
                preflight = await http.options(
                    put_url,
                    headers={
                        "Origin": origin,
                        "Access-Control-Request-Method": "PUT",
                        "Access-Control-Request-Headers": "content-type",
                    },
                )
                return preflight.headers.get("access-control-allow-origin") in (origin, "*")

            for origin in (settings.app_url, *settings.cors_origins):
                allowed = await may_upload(origin)
                report(f"CORS allows {origin}", None if allowed else "it may not upload")
            strangers = await may_upload("https://not-allowed.example")
            report("CORS refuses other websites", "any website may upload" if strangers else None)
            sent = await http.put(put_url, content=body, headers=headers)
            report("Signed upload", None if sent.is_success else f"HTTP {sent.status_code}")
            too_big = await http.put(put_url, content=body * 2, headers=headers)
            report("Wrong size is refused", None if too_big.is_error else "it was accepted")
            part = await http.get(
                await storage.signed_get(key, 60),
                headers={"Range": "bytes=2-5", "Origin": settings.app_url},
            )
            fine = part.status_code == 206 and part.content == b"2345"
            report("Signed playback with seeking", None if fine else f"HTTP {part.status_code}")
            public = await http.get(f"{settings.s3_endpoint_url}/{settings.s3_bucket}/{key}")
            report("Bucket is private", None if public.is_error else "anyone can read it")
            await storage.delete(key)
    except Exception as error:
        report("Storage", type(error).__name__)

    try:
        with TemporaryDirectory(prefix="lowtide-") as folder:
            process = await asyncio.create_subprocess_exec(
                settings.ffmpeg_path, "-v", "error", "-f", "lavfi", "-i", "sine=d=1",
                "-c:a", "aac", str(Path(folder) / "check.m4a"),
            )  # fmt: skip
            report("FFmpeg", None if await process.wait() == 0 else "conversion failed")
    except OSError:
        report("FFmpeg", "not found. Set FFMPEG_PATH, or open a new terminal")
    if failures:
        raise CommandError("Some checks failed. Compare your settings with settings.example.")


async def contents(settings: Settings) -> None:
    """How many rows each table holds, and how many files the bucket holds. Changes nothing."""
    async with database(settings) as sessions, sessions() as session:
        for table in Base.metadata.sorted_tables:
            rows = await session.scalar(select(func.count()).select_from(table))
            print(f"  {rows:>8}  {table.name}")
    async with ObjectStorage(settings) as storage:
        files, size = await storage.totals()
    print(f"  {files:>8}  files in {settings.s3_bucket} ({size / 1_000_000:.1f} MB)")


def write_backup(settings: Settings, folder: Path) -> None:
    file = back_up(
        settings.database_direct_url.get_secret_value(),
        folder,
        pg_dump=settings.pg_dump_path,
        pg_restore=settings.pg_restore_path,
    )
    print(f"Saved {file.resolve()} ({file.stat().st_size / 1_000_000:.1f} MB).")
    print("It holds names, email addresses and listening history. Keep it somewhere private.")


async def read_backup(settings: Settings, file: Path) -> None:
    if settings.restore_database_url is None:
        raise CommandError("Set RESTORE_DATABASE_URL to a new, empty database.")
    url = settings.restore_database_url.get_secret_value()
    amounts = await restore(url, file, pg_restore=settings.pg_restore_path)
    print("Restored: " + ", ".join(f"{n} {name}" for name, n in amounts.items()) + ".")
    print("Everybody has to log in again.")


def show_cors(settings: Settings) -> None:
    print(json.dumps(cors_rules([settings.app_url, *settings.cors_origins]), indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("check", help="test the connections in .env")
    commands.add_parser("cors", help="print the CORS policy, for storage where it is set by hand")
    commands.add_parser("create-owner", help="create the first owner account")
    commands.add_parser("contents", help="count the rows of every table and the stored files")
    backup = commands.add_parser("backup", help="save the database to a file")
    backup.add_argument("--to", type=Path, default=Path("backups"), metavar="FOLDER")
    restoring = commands.add_parser("restore", help="fill an empty database from a backup")
    restoring.add_argument("file", type=Path)
    arguments = parser.parse_args()

    settings = get_settings()
    configure_logging("WARNING", json_logs=False)
    print(f"Settings: {ENV_FILE}, bucket {settings.s3_bucket}", file=sys.stderr)
    try:
        match arguments.command:
            case "check":
                asyncio.run(check(settings))
            case "contents":
                asyncio.run(contents(settings))
            case "cors":
                show_cors(settings)
            case "create-owner":
                asyncio.run(create_owner(settings))
            case "backup":
                write_backup(settings, arguments.to)
            case "restore":
                if not arguments.file.is_file():
                    raise CommandError(f"{arguments.file} does not exist.")
                asyncio.run(read_backup(settings, arguments.file))
    except (CommandError, BackupError) as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
