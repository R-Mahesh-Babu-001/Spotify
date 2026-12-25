"""Serves the built web app from the address of the API, so that both are one site.

Browsers then treat the login cookie as first-party, which Safari on iPhone requires.
"""

import hashlib
import json
import mimetypes
from dataclasses import dataclass, field
from pathlib import Path

import structlog
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, Response

from app.core.errors import NotFoundError
from app.services.app_config import get_config

INDEX = "index.html"
MANIFEST = "manifest.webmanifest"
_ENCODINGS = {"br": ".br", "gzip": ".gz"}  # Best first. Made by the build.
log = structlog.stdlib.get_logger("app.web")
_NOT_PAGES = ("api/", "assets/", "docs", "openapi.json")


@dataclass
class WebFile:
    path: Path
    media_type: str
    cache: str
    tag: str
    compressed: dict[str, Path] = field(default_factory=dict)


def _cache_control(name: str) -> str:
    if name.startswith("assets/"):
        return "public, max-age=31536000, immutable"  # The name changes with the content.
    if name.endswith((".html", ".js", ".webmanifest")):
        return "no-cache"  # Ask each time, or updates would never arrive.
    return "public, max-age=86400"


def find_files(folder: Path) -> dict[str, WebFile]:
    """Every file that can be served. A path that is not in here does not exist."""
    found = {}
    for path in sorted(folder.rglob("*")):
        if not path.is_file() or path.suffix in _ENCODINGS.values():
            continue
        name = path.relative_to(folder).as_posix()
        kind = mimetypes.guess_type(name)[0] or "application/octet-stream"
        packed = {
            encoding: smaller
            for encoding, suffix in _ENCODINGS.items()
            if (smaller := path.with_name(path.name + suffix)).is_file()
        }
        digest = hashlib.sha256(path.read_bytes()).hexdigest()[:20]
        found[name] = WebFile(path, kind, _cache_control(name), digest, packed)
    return found


async def _manifest(app: FastAPI, file: WebFile) -> Response:
    """Phones install the app under the name that the owner saved."""
    content = json.loads(file.path.read_text(encoding="utf-8"))
    try:
        async with app.state.sessions() as session:
            content["name"] = content["short_name"] = (await get_config(session)).app_name
    except Exception:
        log.warning("manifest_without_saved_name")
    return Response(
        json.dumps(content), media_type=file.media_type, headers={"Cache-Control": file.cache}
    )


def serve_web(app: FastAPI, folder: Path) -> None:
    # Windows takes these from the registry, where they can be wrong.
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("application/manifest+json", ".webmanifest")
    mimetypes.add_type("font/woff2", ".woff2")
    mimetypes.add_type("image/webp", ".webp")
    files = find_files(folder)
    if INDEX not in files:
        msg = f"WEB_DIR has no {INDEX}. Build the web app first."
        raise RuntimeError(msg)

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def web(path: str, request: Request) -> Response:
        file = files.get(path or INDEX)
        if file is None:
            # Addresses of pages are known only to the web app. Missing files are really missing.
            if path.startswith(_NOT_PAGES) or "." in path.rsplit("/", 1)[-1]:
                raise NotFoundError("This page does not exist.")
            file = files[INDEX]
        if path == MANIFEST:
            return await _manifest(app, file)
        accepted = request.headers.get("accept-encoding", "")
        encoding = next((name for name in file.compressed if name in accepted), None)
        tag = f'"{file.tag}-{encoding or "plain"}"'
        headers = {"Cache-Control": file.cache, "ETag": tag, "Vary": "Accept-Encoding"}
        if tag in request.headers.get("if-none-match", ""):
            return Response(status_code=304, headers=headers)
        if encoding:
            headers["Content-Encoding"] = encoding
        source = file.compressed[encoding] if encoding else file.path
        return FileResponse(source, media_type=file.media_type, headers=headers)
