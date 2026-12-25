"""Security headers, request limits, and the web app served by the API."""

from collections.abc import AsyncGenerator, AsyncIterator
from pathlib import Path

import pytest
from fastapi import FastAPI, Request
from httpx import ASGITransport, AsyncClient

from app.api.deps import client_address
from app.core.config import Settings
from app.core.protection import MAX_BODY_BYTES, content_security_policy
from app.main import create_app


async def test_every_answer_has_security_headers(client: AsyncClient) -> None:
    for path in ("/health", "/api/v1/me", "/api/v1/nope"):
        headers = (await client.get(path)).headers
        assert headers["X-Content-Type-Options"] == "nosniff"
        assert headers["X-Frame-Options"] == "DENY"
        assert "script-src 'self';" in headers["Content-Security-Policy"]
        assert "Strict-Transport-Security" not in headers  # Only with HTTPS, in production.
    assert (await client.get("/api/v1/me")).headers["Cache-Control"] == "no-store"


def test_policy_allows_only_our_storage(settings: Settings) -> None:
    settings.s3_endpoint_url = "https://abc.r2.cloudflarestorage.com/ignored"
    policy = content_security_policy(settings)
    assert "media-src 'self' blob: https://abc.r2.cloudflarestorage.com;" in policy
    assert "unsafe-eval" not in policy
    assert "*" not in policy


async def test_large_requests_are_refused(client: AsyncClient) -> None:
    url = "/api/v1/auth/login"
    big = b"x" * (MAX_BODY_BYTES + 1)
    assert (await client.post(url, content=big)).status_code == 413

    async def pieces() -> AsyncIterator[bytes]:
        for _ in range(11):
            yield b"x" * (MAX_BODY_BYTES // 10)

    sent = await client.post(url, content=pieces(), headers={"Content-Type": "application/json"})
    assert sent.status_code == 413


async def test_cors_allows_only_listed_origins(settings: Settings) -> None:
    settings.cors_origins = ["https://music.example.com"]
    transport = ASGITransport(app=create_app(settings))
    async with AsyncClient(transport=transport, base_url="https://test") as client:
        for origin, allowed in {
            "https://music.example.com": True,
            "https://music.example.com.evil.example": False,
            "http://music.example.com": False,
            "null": False,
        }.items():
            ask = {"Origin": origin, "Access-Control-Request-Method": "POST"}
            answer = await client.options("/api/v1/auth/login", headers=ask)
            assert ("access-control-allow-origin" in answer.headers) is allowed, origin


@pytest.mark.parametrize(
    ("header", "sent", "expected"),
    [
        ("", {"CF-Connecting-IP": "9.9.9.9", "X-Forwarded-For": "9.9.9.9"}, "10.0.0.1"),
        ("CF-Connecting-IP", {"CF-Connecting-IP": "9.9.9.9"}, "9.9.9.9"),
        ("CF-Connecting-IP", {}, "10.0.0.1"),
    ],
)
def test_visitor_address(
    settings: Settings, header: str, sent: dict[str, str], expected: str
) -> None:
    settings.client_ip_header = header
    raw = [(name.lower().encode(), value.encode()) for name, value in sent.items()]
    request = Request({"type": "http", "headers": raw, "client": ("10.0.0.1", 1)})
    assert client_address(request, settings) == expected


@pytest.fixture
async def site(settings: Settings, tmp_path: Path) -> AsyncGenerator[AsyncClient]:
    web = tmp_path / "web"
    (web / "assets").mkdir(parents=True)
    (tmp_path / "secret.txt").write_text("secret")
    (web / "index.html").write_text("<title>Mahesh Music</title>")
    (web / "sw.js").write_text("// worker")
    (web / "manifest.webmanifest").write_text('{"name": "Mahesh Music"}')
    (web / "assets" / "app-1.js").write_text("plain")
    (web / "assets" / "app-1.js.br").write_bytes(b"packed")
    settings.web_dir = str(web)
    app: FastAPI = create_app(settings)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test") as client:
        yield client


async def test_web_app_and_api_share_one_address(site: AsyncClient) -> None:
    for page in ("/", "/library", "/admin/songs/1"):
        answer = await site.get(page)
        assert "<title>Mahesh Music" in answer.text
        assert answer.headers["Cache-Control"] == "no-cache"
        assert "Content-Security-Policy" in answer.headers
    assert (await site.get("/health")).json() == {"status": "ok", "test_data": False}
    for missing in ("/api/v1/nope", "/assets/old.js", "/nope.png", "/app-1.js.br"):
        answer = await site.get(missing)
        assert (answer.status_code, answer.json()["code"]) == (404, "not_found"), missing


async def test_files_are_cached_and_compressed(site: AsyncClient) -> None:
    packed = await site.get("/assets/app-1.js", headers={"Accept-Encoding": "gzip, br"})
    assert packed.headers["Content-Encoding"] == "br"
    assert packed.headers["Content-Type"].startswith("text/javascript")
    assert "immutable" in packed.headers["Cache-Control"]
    plain = await site.get("/assets/app-1.js", headers={"Accept-Encoding": "identity"})
    assert plain.text == "plain"
    again = await site.get(
        "/assets/app-1.js",
        headers={"Accept-Encoding": "identity", "If-None-Match": plain.headers["ETag"]},
    )
    assert (again.status_code, again.content) == (304, b"")
    assert (await site.get("/sw.js")).headers["Cache-Control"] == "no-cache"
    # Without a database, as here, the name from the build.
    assert (await site.get("/manifest.webmanifest")).json() == {"name": "Mahesh Music"}


@pytest.mark.parametrize("path", ["/../secret.txt", "/%2e%2e/secret.txt", "/..%5csecret.txt"])
async def test_files_outside_the_folder_stay_hidden(site: AsyncClient, path: str) -> None:
    assert "secret" not in (await site.get(path)).text
