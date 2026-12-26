"""The only way for tests to a database or a bucket: the TEST_ values in backend/.env.

They stop when a value is missing, or could be the live one.
"""

import os
import secrets
from collections.abc import Mapping, Sequence
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

from app.core.config import ENV_FILE, Settings

ERASED = "TEST_DATABASE_URL"
DATABASES = (ERASED, "TEST_APP_DATABASE_URL", "TEST_APP_DATABASE_DIRECT_URL")
STORAGE = (
    "TEST_S3_ENDPOINT_URL",
    "TEST_S3_REGION",
    "TEST_S3_BUCKET",
    "TEST_S3_ACCESS_KEY",
    "TEST_S3_SECRET_KEY",
)
NAMES = DATABASES + STORAGE
LIVE_DATABASES = ("DATABASE_URL", "DATABASE_DIRECT_URL")
LIVE = (*LIVE_DATABASES, "S3_BUCKET", "S3_ACCESS_KEY")

API_PORT = 8001
WEB_APP = "http://localhost:5174"
# The API with the built app, and the go-between of e2e-pwa.mjs.
OTHER_ORIGINS = [f"http://localhost:{API_PORT}", "http://localhost:4180"]

type Values = Mapping[str, str | None]


class NotATestError(Exception):
    """Names the setting that is wrong. Never holds its value."""


def _server(url: str) -> tuple[str, int]:
    """Neon gives every branch its own host, so another host is another branch."""
    try:
        parsed = make_url(url)
    except ArgumentError, ValueError:
        return "", 0
    return (parsed.host or "").lower().rstrip(".").replace("-pooler", ""), parsed.port or 5432


def problems(test: Values, live: Sequence[Values]) -> list[str]:
    """Why tests may not run. An empty list means that they may."""
    missing = [f"{name} is missing" for name in NAMES if not test.get(name)]
    if missing:
        return missing
    found = []
    live_servers = {
        _server(url) for place in live for name in LIVE_DATABASES if (url := place.get(name))
    }
    for name in DATABASES:
        server = _server(test[name] or "")
        if not server[0]:
            found.append(f"{name} is not a database address")
        elif server in live_servers:
            found.append(f"{name} is on the live database server")
    if not found:
        erased = make_url(test[ERASED] or "").database, _server(test[ERASED] or "")
        for name in DATABASES[1:]:
            if (make_url(test[name] or "").database, _server(test[name] or "")) == erased:
                found.append(f"{ERASED} is erased by pytest, so it may not be {name}")
    if "test" not in (test["TEST_S3_BUCKET"] or ""):
        found.append("TEST_S3_BUCKET has no test in its name")
    for name in ("S3_BUCKET", "S3_ACCESS_KEY"):
        if test[f"TEST_{name}"] in {place.get(name) for place in live}:
            found.append(f"TEST_{name} is the live one")
    return found


def read(env_file: Path = ENV_FILE) -> dict[str, str]:
    """The checked TEST_ values. Raises NotATestError otherwise."""
    saved = dotenv_values(env_file) if env_file.is_file() else {}
    if saved and (unknown := [name for name in LIVE if not saved.get(name)]):
        # Without the live values nobody can tell whether the others are different.
        raise NotATestError(f"{', '.join(unknown)} is missing, so nothing can be compared")
    test = {name: os.environ.get(name) or saved.get(name) or "" for name in NAMES}
    if found := problems(test, [saved, os.environ]):
        raise NotATestError("; ".join(found))
    return test


def app_settings() -> Settings:
    """Settings of the app for the browser tests. Everything that is live is replaced."""
    test = read()
    dist = ENV_FILE.parent.parent / "frontend" / "dist"
    return Settings(
        environment="development",
        allow_test_data=True,
        app_url=WEB_APP,
        cors_origins=OTHER_ORIGINS,
        web_dir=str(dist) if (dist / "index.html").is_file() else "",
        client_ip_header="",
        database_url=test["TEST_APP_DATABASE_URL"],
        database_direct_url=test["TEST_APP_DATABASE_DIRECT_URL"],
        restore_database_url=None,
        auth_secret=secrets.token_urlsafe(48),
        smtp_host="",
        s3_endpoint_url=test["TEST_S3_ENDPOINT_URL"],
        s3_public_endpoint_url="",
        s3_region=test["TEST_S3_REGION"],
        s3_bucket=test["TEST_S3_BUCKET"],
        s3_access_key=test["TEST_S3_ACCESS_KEY"],
        s3_secret_key=test["TEST_S3_SECRET_KEY"],
        storage_limit_gb=1,
    )
