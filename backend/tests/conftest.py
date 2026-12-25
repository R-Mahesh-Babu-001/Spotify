import asyncio
import logging
import subprocess
from collections.abc import AsyncGenerator, Awaitable, Callable, Generator
from pathlib import Path
from typing import Any

import boto3
import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from moto.server import ThreadedMotoServer
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.core.config import Settings
from app.db.base import Base
from app.db.session import create_engine
from app.main import create_app
from app.models import Role, User

BACKEND = Path(__file__).resolve().parent.parent
ENV_EXAMPLE = BACKEND / ".env.example"
MARKER = "lowtide-test"
PASSWORD = "correct horse battery"


@pytest.fixture
def settings(monkeypatch: pytest.MonkeyPatch) -> Settings:
    for name in Settings.model_fields:
        monkeypatch.delenv(name.upper(), raising=False)
    return Settings(_env_file=ENV_EXAMPLE, environment="test")  # type: ignore[call-arg]


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return create_app(settings)


@pytest.fixture
async def client(app: FastAPI) -> AsyncGenerator[AsyncClient]:
    # The lifespan is not run, so unit tests need no running services.
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="https://test") as http:
        yield http


# Everything below is for tests marked "integration".


def _address(url: str) -> tuple[str | None, str | None]:
    parsed = make_url(url)
    return (parsed.host or "").replace("-pooler", ""), parsed.database


async def _claim_database(url: str) -> None:
    """Refuse to erase a database unless it is empty or was marked by an earlier test run."""
    engine = create_engine(url)
    async with engine.begin() as connection:
        marker = await connection.scalar(
            text("SELECT obj_description('public'::regnamespace, 'pg_namespace')")
        )
        tables = await connection.scalar(
            text("SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")
        )
        if marker != MARKER and tables:
            pytest.exit("TEST_DATABASE_URL has tables that are not from these tests. Stopped.", 1)
        await connection.execute(text(f"COMMENT ON SCHEMA public IS '{MARKER}'"))
    await engine.dispose()


@pytest.fixture(scope="session")
def database_url() -> str:
    own = Settings(_env_file=[ENV_EXAMPLE, BACKEND / ".env"])  # type: ignore[call-arg]
    if own.test_database_url is None:
        pytest.fail("Set TEST_DATABASE_URL in backend/.env. See docs/SETUP.md.", pytrace=False)
    url = own.test_database_url.get_secret_value()
    in_use = {own.database_url.get_secret_value(), own.database_direct_url.get_secret_value()}
    if _address(url) in {_address(other) for other in in_use}:
        pytest.fail("TEST_DATABASE_URL is the development database.", pytrace=False)
    asyncio.run(_claim_database(url))
    config = Config(BACKEND / "alembic.ini")
    config.attributes["database_url"] = url
    # Also proves that every migration can be undone.
    command.upgrade(config, "head")
    command.downgrade(config, "base")
    command.upgrade(config, "head")
    return url


@pytest.fixture(scope="session")
def storage_url() -> Generator[str]:
    """A local S3 server in memory. Tests never touch the R2 bucket."""
    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    server = ThreadedMotoServer(ip_address="127.0.0.1", port=0)
    server.start()
    host, port = server.get_host_and_port()
    yield f"http://{host}:{port}"
    server.stop()


@pytest.fixture
def live_settings(database_url: str, storage_url: str) -> Settings:
    own = Settings(_env_file=[ENV_EXAMPLE, BACKEND / ".env"])  # type: ignore[call-arg]
    return Settings(  # type: ignore[call-arg]
        _env_file=ENV_EXAMPLE,
        environment="test",
        database_url=database_url,
        database_direct_url=database_url,
        test_database_url=None,
        s3_endpoint_url=storage_url,
        s3_public_endpoint_url="",
        s3_region="us-east-1",
        s3_access_key="local-only",
        s3_secret_key="local-only",
        s3_bucket="lowtide-test",
        smtp_host="",
        upload_max_mb=5,
        audio_enable_256k=False,
        audio_keep_originals=False,
        ffmpeg_path=own.ffmpeg_path,
        ffprobe_path=own.ffprobe_path,
    )


@pytest.fixture
def bucket(live_settings: Settings) -> Generator[Any]:
    s3 = boto3.resource(
        "s3",
        endpoint_url=live_settings.s3_endpoint_url,
        region_name="us-east-1",
        aws_access_key_id="local-only",
        aws_secret_access_key="local-only",
    )
    found = s3.Bucket(live_settings.s3_bucket)
    found.create()
    yield found
    found.objects.delete()


@pytest.fixture
async def live_app(live_settings: Settings, bucket: Any) -> AsyncGenerator[FastAPI]:
    app = create_app(live_settings)
    async with app.router.lifespan_context(app):
        tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
        async with app.state.sessions.begin() as session:
            await session.execute(text(f"TRUNCATE {tables}"))
        yield app


@pytest.fixture
async def http(live_app: FastAPI) -> AsyncGenerator[AsyncClient]:
    transport = ASGITransport(app=live_app)
    async with AsyncClient(transport=transport, base_url="https://test") as client:
        yield client


type Headers = dict[str, str]
type LoginAs = Callable[[Role], Awaitable[Headers]]


@pytest.fixture
def login_as(live_app: FastAPI, http: AsyncClient) -> LoginAs:
    async def login(role: Role) -> Headers:
        email = f"{role}@example.com"
        body = {"email": email, "password": PASSWORD, "display_name": role.title()}
        response = await http.post("/api/v1/auth/signup", json=body)
        assert response.status_code == 201, response.text
        async with live_app.state.sessions.begin() as session:
            user = await session.get_one(User, response.json()["user"]["id"])
            user.role = role
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    return login


@pytest.fixture(scope="session")
def samples(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Path]:
    """Small media files made by FFmpeg."""
    own = Settings(_env_file=[ENV_EXAMPLE, BACKEND / ".env"])  # type: ignore[call-arg]
    folder = tmp_path_factory.mktemp("media")

    def make(name: str, *arguments: str) -> Path:
        target = folder / name
        subprocess.run(
            [own.ffmpeg_path, "-v", "error", "-y", *arguments, str(target)], check=True, timeout=60
        )
        return target

    tone = ("-f", "lavfi", "-i", "sine=frequency=330:duration=3")
    picture = ("-f", "lavfi", "-i", "color=orange:size=700x500:duration=1")
    art = make("art.png", *picture, "-frames:v", "1")
    return {
        "art": art,
        "mp3": make("tone.mp3", *tone),
        "wav": make("tone.wav", *tone),
        "flac": make("tone.flac", *tone),
        "m4a": make("tone.m4a", *tone),
        "tagged": make(
            "tagged.mp3", *tone, "-i", str(art), "-map", "0:a", "-map", "1:v", "-c:v", "copy",
            "-id3v2_version", "3", "-disposition:v", "attached_pic",
        ),
        "video": make("film.mp4", *picture, *tone, "-shortest"),
    }  # fmt: skip
