import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from botocore.exceptions import ClientError
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import delete, select, update

from app.core.config import Settings
from app.models import Album, AuditEntry, Genre, Role, Song, StorageDeletion
from tests.conftest import Headers, LoginAs

pytestmark = pytest.mark.integration
ADMIN = "/api/v1/admin/songs"

type Upload = Callable[..., Awaitable[dict[str, Any]]]


@pytest.fixture
async def editor(login_as: LoginAs) -> Headers:
    return await login_as(Role.editor)


@pytest.fixture
def start(http: AsyncClient, editor: Headers) -> Upload:
    async def begin(file: Path, artwork: Path | None = None, **fields: Any) -> dict[str, Any]:
        body = {
            "file_name": file.name,
            "content_type": "audio/mpeg",
            "size_bytes": file.stat().st_size,
            "title": "Low Tide",
            "artist": "Nadia Vance",
            "publish_status": "published",
        } | fields
        if artwork:
            size = artwork.stat().st_size
            body["artwork"] = {"content_type": "image/png", "size_bytes": size}
        response = await http.post(ADMIN, json=body, headers=editor)
        assert response.status_code == 201, response.text
        started: dict[str, Any] = response.json()
        return started

    return begin


@pytest.fixture
def upload(live_app: FastAPI, http: AsyncClient, editor: Headers, start: Upload) -> Upload:
    """Do what the browser does: ask for links, PUT to storage, then report back."""

    async def run(file: Path, artwork: Path | None = None, **fields: Any) -> dict[str, Any]:
        started = await start(file, artwork, **fields)
        async with httpx.AsyncClient() as browser:
            for source, link in ((file, started["audio"]), (artwork, started["artwork"])):
                if source and link:
                    sent = await browser.put(
                        link["url"], content=source.read_bytes(), headers=link["headers"]
                    )
                    assert sent.is_success
        url = f"{ADMIN}/{started['song']['id']}"
        done = await http.post(f"{url}/complete", headers=editor)
        assert done.status_code == 202, done.text
        await live_app.state.processor.wait()
        song: dict[str, Any] = (await http.get(url, headers=editor)).json()
        return song

    return run


def _files(bucket: Any) -> set[str]:
    return {item.key for item in bucket.objects.all()}


@pytest.mark.parametrize("kind", ["mp3", "wav", "flac", "m4a"])
async def test_every_format_becomes_streamable_aac(
    http: AsyncClient, bucket: Any, samples: dict[str, Path], editor: Headers, upload: Upload,
    kind: str,
) -> None:  # fmt: skip
    song = await upload(samples[kind])
    assert song["processing_status"] == "ready", song
    assert abs(song["duration_ms"] - 3000) < 150
    # The upload is gone; only the 128k version is kept.
    assert _files(bucket) == {f"tracks/{song['id']}/128.m4a"}

    stream = await http.post(f"/api/v1/songs/{song['id']}/stream", headers=editor)
    assert stream.json()["bitrate_kbps"] == 128
    assert stream.headers["cache-control"] == "no-store"
    async with httpx.AsyncClient() as player:
        whole = await player.get(stream.json()["url"])
        part = await player.get(stream.json()["url"], headers={"Range": "bytes=100-199"})
    assert whole.headers["content-type"] == "audio/mp4"
    assert part.status_code == 206
    assert part.content == whole.content[100:200]
    # The index comes before the audio, so playback starts without the whole file.
    assert whole.content.index(b"moov") < whole.content.index(b"mdat")


async def test_signed_links_are_short_lived_and_fixed(
    samples: dict[str, Path], start: Upload
) -> None:
    started = await start(samples["mp3"])
    query = parse_qs(urlsplit(started["audio"]["url"]).query)
    assert query["X-Amz-Expires"] == ["900"]
    # Storage refuses another size or type, because both are signed.
    assert query["X-Amz-SignedHeaders"] == ["content-length;content-type;host"]


async def test_artwork_is_cropped_into_three_sizes(
    http: AsyncClient, bucket: Any, samples: dict[str, Path], editor: Headers, upload: Upload
) -> None:
    song = await upload(samples["mp3"], samples["art"])
    covers = {f"covers/{song['id']}/{size}.webp" for size in (128, 320, 640)}
    assert covers < _files(bucket)
    async with httpx.AsyncClient() as browser:
        image = await browser.get(song["artwork"]["medium"])
    assert image.content[8:12] == b"WEBP"
    again = (await http.get(f"{ADMIN}/{song['id']}", headers=editor)).json()
    assert again["artwork"] == song["artwork"]  # the same links, so browsers can cache


async def test_artwork_inside_the_tags_goes_to_the_album(
    bucket: Any, samples: dict[str, Path], upload: Upload
) -> None:
    song = await upload(samples["tagged"], album="Tides")
    assert song["artwork"] is not None
    assert f"covers/{song['album']['id']}/640.webp" in _files(bucket)


async def test_fake_and_unsuitable_files_fail_with_a_reason(
    bucket: Any, samples: dict[str, Path], upload: Upload, tmp_path: Path
) -> None:
    fake = tmp_path / "virus.mp3"
    fake.write_bytes(b"MZ" + b"\0" * 500)
    cut = tmp_path / "cut.mp3"
    cut.write_bytes(b"ID3" + b"\0" * 500)
    for file in (fake, cut, samples["video"]):
        song = await upload(file)
        assert song["processing_status"] == "failed", file.name
        assert song["failure_code"] == "invalid_file"
        assert song["can_retry"] is False
    assert _files(bucket) == set()


async def test_the_same_file_twice_is_a_duplicate(
    bucket: Any, samples: dict[str, Path], upload: Upload
) -> None:
    first = await upload(samples["mp3"])
    second = await upload(samples["mp3"], title="Another name")
    assert second["failure_code"] == "duplicate"
    assert _files(bucket) == {f"tracks/{first['id']}/128.m4a"}


async def test_upload_must_arrive_whole(
    http: AsyncClient, bucket: Any, samples: dict[str, Path], editor: Headers, start: Upload
) -> None:
    started = await start(samples["mp3"])
    url = f"{ADMIN}/{started['song']['id']}/complete"
    missing = await http.post(url, headers=editor)
    assert missing.json()["code"] == "upload_incomplete"
    bucket.put_object(Key=f"uploads/{started['song']['id']}/audio", Body=b"half")
    assert (await http.post(url, headers=editor)).status_code == 409


async def test_failure_on_our_side_can_be_retried(
    live_app: FastAPI, http: AsyncClient, bucket: Any, samples: dict[str, Path], editor: Headers,
    upload: Upload, monkeypatch: pytest.MonkeyPatch,
) -> None:  # fmt: skip
    storage = live_app.state.storage
    with monkeypatch.context() as broken:

        async def refuse(*_: Any) -> int:
            raise OSError("storage is down")

        broken.setattr(storage, "upload", refuse)
        song = await upload(samples["mp3"])
    assert (song["failure_code"], song["can_retry"]) == ("internal_error", True)
    assert "storage is down" not in str(song)

    retried = await http.post(f"{ADMIN}/{song['id']}/retry", headers=editor)
    assert retried.status_code == 202
    await live_app.state.processor.wait()
    song = (await http.get(f"{ADMIN}/{song['id']}", headers=editor)).json()
    assert song["processing_status"] == "ready"
    again = await http.post(f"{ADMIN}/{song['id']}/retry", headers=editor)
    assert again.json()["code"] == "not_retryable"


async def test_a_song_is_processed_once_when_started_twice(
    live_app: FastAPI, samples: dict[str, Path], upload: Upload
) -> None:
    song = await upload(samples["mp3"])
    async with live_app.state.sessions.begin() as session:
        await session.execute(
            update(Song).values(processing_status="queued", source_key="uploads/gone")
        )
    processor = live_app.state.processor
    claims = await asyncio.gather(
        *(processor._claim(song["id"], datetime.now(UTC)) for _ in range(4))
    )
    assert sum(claim is not None for claim in claims) == 1


async def test_uploads_stop_at_the_limits(
    http: AsyncClient, live_settings: Settings, live_app: FastAPI, samples: dict[str, Path],
    editor: Headers, start: Upload,
) -> None:  # fmt: skip
    body = {
        "file_name": "a.mp3", "content_type": "audio/mpeg", "size_bytes": 6_000_000,
        "title": "A", "artist": "B",
    }  # fmt: skip
    large = await http.post(ADMIN, json=body, headers=editor)
    assert large.json()["code"] == "file_too_large"
    wrong = await http.post(ADMIN, json=body | {"content_type": "text/html"}, headers=editor)
    assert wrong.status_code == 422

    size = samples["mp3"].stat().st_size
    live_app.state.settings.storage_limit_gb = size * 1.1 / 1_000_000_000
    await start(samples["mp3"])
    report = (await http.get("/api/v1/admin/storage", headers=editor)).json()
    assert report["used_bytes"] == size
    assert (report["warning"], report["full"]) == (True, False)
    full = await http.post(ADMIN, json=body | {"size_bytes": size}, headers=editor)
    assert (full.status_code, full.json()["code"]) == (507, "storage_full")


async def test_wrong_storage_keys_are_named_before_anything_is_sent(
    http: AsyncClient, live_app: FastAPI, editor: Headers, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def refuse() -> None:
        raise ClientError({"Error": {"Code": "SignatureDoesNotMatch"}}, "ListObjectsV2")

    monkeypatch.setattr(live_app.state.storage, "ping", refuse)
    body = {
        "file_name": "a.mp3", "content_type": "audio/mpeg", "size_bytes": 1, "title": "A",
        "artist": "B",
    }  # fmt: skip
    answer = await http.post(ADMIN, json=body, headers=editor)
    assert (answer.status_code, answer.json()["code"]) == (503, "storage_not_ready")
    assert "SignatureDoesNotMatch" in answer.json()["detail"]
    assert (await http.get(ADMIN, headers=editor)).json()["items"] == []


async def test_deleting_removes_the_files_even_if_storage_was_down(
    live_app: FastAPI, http: AsyncClient, bucket: Any, samples: dict[str, Path], editor: Headers,
    upload: Upload, monkeypatch: pytest.MonkeyPatch,
) -> None:  # fmt: skip
    song = await upload(samples["mp3"], samples["art"])
    processor = live_app.state.processor
    with monkeypatch.context() as broken:

        async def refuse(_: str) -> None:
            raise OSError

        broken.setattr(live_app.state.storage, "delete", refuse)
        deleted = await http.delete(f"{ADMIN}/{song['id']}", headers=editor)
        assert deleted.status_code == 204
        await processor.wait()
    assert _files(bucket)
    await processor.run_deletions()
    assert _files(bucket) == set()
    async with live_app.state.sessions() as session:
        assert await session.scalar(select(StorageDeletion)) is None
        actions = set(await session.scalars(select(AuditEntry.action)))
    assert actions == {"song.uploaded", "song.deleted"}


async def test_listeners_only_see_released_songs(
    live_app: FastAPI, http: AsyncClient, samples: dict[str, Path], editor: Headers,
    upload: Upload, login_as: LoginAs,
) -> None:  # fmt: skip
    song = await upload(samples["mp3"], publish_status="draft")
    listener = await login_as(Role.user)
    url = f"/api/v1/songs/{song['id']}"

    async def visible() -> tuple[int, int, int, int]:
        listed = (await http.get("/api/v1/songs", headers=listener)).json()["items"]
        found = (await http.get("/api/v1/search?q=low", headers=listener)).json()
        return (
            (await http.get(url, headers=listener)).status_code,
            (await http.post(f"{url}/stream", headers=listener)).status_code,
            len(listed),
            len(found["songs"]) + len(found["artists"]),
        )

    assert await visible() == (404, 404, 0, 0)
    assert (await http.post(f"{url}/stream", headers=editor)).status_code == 200
    assert (await http.post(f"{url}/stream")).status_code == 401

    soon = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    body = {"publish_status": "scheduled", "publish_at": soon}
    assert (await http.patch(f"{ADMIN}/{song['id']}", json=body, headers=editor)).is_success
    assert await visible() == (404, 404, 0, 0)
    async with live_app.state.sessions.begin() as session:
        past = datetime.now(UTC) - timedelta(seconds=1)
        await session.execute(update(Song).values(publish_at=past))
    assert await visible() == (200, 200, 1, 1)
    hidden = {"publish_status": "hidden"}
    assert (await http.patch(f"{ADMIN}/{song['id']}", json=hidden, headers=editor)).is_success
    assert await visible() == (404, 404, 0, 0)


async def test_editing_changes_only_what_was_sent(
    live_app: FastAPI, http: AsyncClient, samples: dict[str, Path], editor: Headers, upload: Upload
) -> None:
    async with live_app.state.sessions.begin() as session:
        session.add(Genre(name="Jazz", slug="jazz"))
    song = await upload(samples["mp3"], genre="jazz", album="Tides", lyrics="La")
    url = f"{ADMIN}/{song['id']}"
    changed = (
        await http.patch(url, json={"title": "High Tide", "artist": "Aria Chen"}, headers=editor)
    ).json()
    assert (changed["title"], changed["artist"]["name"]) == ("High Tide", "Aria Chen")
    assert (changed["genre"]["name"], changed["lyrics"]) == ("Jazz", "La")
    assert changed["album"]["name"] == "Tides"
    assert changed["publish_status"] == "published"
    found = (await http.get("/api/v1/search?q=aria%20high", headers=editor)).json()
    assert [item["title"] for item in found["songs"]] == ["High Tide"]
    for bad in ({"title": None}, {"publish_status": "scheduled"}, {"genre": "polka"}):
        assert (await http.patch(url, json=bad, headers=editor)).is_client_error


@pytest.fixture
async def catalog(live_app: FastAPI, editor: Headers, start: Upload, samples: Any) -> None:
    """Songs that are ready, without spending time on audio."""
    rows = [
        ("Paper Satellites", "Juno & The Pines", "Orbit"),
        ("Midnight Pulse", "Soren Vale", None),
        ("Midnight Echoes", "Aria Chen", None),
        ("ಮಧ್ಯರಾತ್ರಿ", "ಕಾವ್ಯ", None),
    ]
    for title, artist, album in rows:
        await start(samples["mp3"], title=title, artist=artist, album=album)
    async with live_app.state.sessions.begin() as session:
        await session.execute(update(Song).values(processing_status="ready", audio_key="x"))


@pytest.mark.usefixtures("catalog")
@pytest.mark.parametrize(
    ("query", "songs", "artists", "albums"),
    [
        ("midnight", {"Midnight Pulse", "Midnight Echoes"}, set(), set()),
        ("midn", {"Midnight Pulse", "Midnight Echoes"}, set(), set()),
        ("midnigth puls", {"Midnight Pulse"}, set(), set()),
        ("juno", {"Paper Satellites"}, {"Juno & The Pines"}, set()),
        ("paper juno", {"Paper Satellites"}, {"Juno & The Pines"}, set()),
        ("orbit", {"Paper Satellites"}, set(), {"Orbit"}),
        ("ಮಧ್ಯ", {"ಮಧ್ಯರಾತ್ರಿ"}, set(), set()),
        ("' | & ! ( :* \\", set(), set(), set()),
        ("%", set(), set(), set()),
        ("zzzz", set(), set(), set()),
    ],
)
async def test_search(
    http: AsyncClient, editor: Headers, query: str,
    songs: set[str], artists: set[str], albums: set[str],
) -> None:  # fmt: skip
    response = await http.get("/api/v1/search", params={"q": query}, headers=editor)
    assert response.status_code == 200, response.text
    found = response.json()
    assert {item["title"] for item in found["songs"]} == songs
    assert {item["name"] for item in found["artists"]} == artists
    assert {item["title"] for item in found["albums"]} == albums


@pytest.mark.usefixtures("catalog")
async def test_best_match_comes_first(http: AsyncClient, editor: Headers) -> None:
    found = await http.get("/api/v1/search?q=midnight%20pulse", headers=editor)
    assert found.json()["songs"][0]["title"] == "Midnight Pulse"


@pytest.mark.usefixtures("catalog")
async def test_pages_cover_everything_once(http: AsyncClient, editor: Headers) -> None:
    seen: list[str] = []
    cursor: str | None = None
    for _ in range(5):
        parameters = {"limit": 3} | ({"cursor": cursor} if cursor else {})
        page = (await http.get("/api/v1/songs", params=parameters, headers=editor)).json()
        seen += [item["title"] for item in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert seen == ["ಮಧ್ಯರಾತ್ರಿ", "Midnight Echoes", "Midnight Pulse", "Paper Satellites"]
    broken = await http.get("/api/v1/songs?cursor=nonsense", headers=editor)
    assert broken.json()["code"] == "invalid_cursor"


async def test_uploads_are_limited(http: AsyncClient, live_app: FastAPI, editor: Headers) -> None:
    from app.services import rate_limit

    body = {
        "file_name": "a.mp3", "content_type": "audio/mpeg", "size_bytes": 1, "title": "A",
        "artist": "B",
    }  # fmt: skip
    user_id = (await http.get("/api/v1/me", headers=editor)).json()["id"]
    limiter = rate_limit.RateLimiter(live_app.state.sessions)
    for _ in range(rate_limit.UPLOAD_PER_USER.attempts):
        await limiter.hit(rate_limit.UPLOAD_PER_USER, user_id)
    assert (await http.post(ADMIN, json=body, headers=editor)).status_code == 429


async def test_downloads_only_where_allowed(
    http: AsyncClient, login_as: LoginAs, upload: Upload, samples: dict[str, Path]
) -> None:
    listener = await login_as(Role.user)
    song = await upload(samples["mp3"], publish_status="published")
    url = f"/api/v1/songs/{song['id']}/download"
    allowed = await http.post(url, headers=listener)
    assert allowed.status_code == 200, allowed.text
    async with AsyncClient() as storage:
        file = await storage.get(allowed.json()["url"])
    assert len(file.content) == allowed.json()["size_bytes"] > 1000

    assert (await http.post(url)).status_code == 401


async def test_download_is_refused_when_the_song_forbids_it(
    http: AsyncClient, editor: Headers, upload: Upload, samples: dict[str, Path]
) -> None:
    song = await upload(samples["mp3"], publish_status="published", allow_download=False)
    refused = await http.post(f"/api/v1/songs/{song['id']}/download", headers=editor)
    assert (refused.status_code, refused.json()["code"]) == (403, "forbidden")


async def test_text_that_the_database_cannot_store_is_refused(
    http: AsyncClient, editor: Headers
) -> None:
    answer = await http.get("/api/v1/search", params={"q": "a\x00b"}, headers=editor)
    assert answer.status_code == 422


class FlakyDatabase:
    """The processor's database, which refuses the next transactions."""

    def __init__(self, processor: Any) -> None:
        self._real = processor._sessions
        self.failures = 0
        processor._sessions = self

    def __call__(self) -> Any:
        return self._real()

    def begin(self) -> Any:
        if self.failures > 0:
            self.failures -= 1
            raise OSError("the database is waking up")
        return self._real.begin()


@pytest.fixture
def flaky(live_app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> FlakyDatabase:
    waits = "app.services.processing."
    monkeypatch.setattr(waits + "_SAVE_AGAIN_AFTER", (0.01, 0.01), raising=False)
    monkeypatch.setattr(waits + "_LOOK_AGAIN_AFTER", (0.01, 0.01), raising=False)
    return FlakyDatabase(live_app.state.processor)


@pytest.mark.parametrize("failures", [1, 6])
async def test_a_song_does_not_get_stuck_when_the_database_is_away(
    samples: dict[str, Path], upload: Upload, flaky: FlakyDatabase, failures: int
) -> None:
    flaky.failures = failures  # One is a short break. Six outlast the quick attempts.
    song = await upload(samples["mp3"])
    assert song["processing_status"] == "ready"


def _once(first: Any, app: FastAPI) -> Any:
    rest = iter([first])
    real = app.state.storage.upload
    return lambda *arguments: next(rest, real)(*arguments)


@pytest.mark.parametrize("failures", [1, 6])
async def test_a_failure_is_saved_even_when_the_database_is_away(
    live_app: FastAPI, samples: dict[str, Path], upload: Upload, flaky: FlakyDatabase,
    monkeypatch: pytest.MonkeyPatch, failures: int,
) -> None:  # fmt: skip
    async def refuse(*_: Any) -> int:
        flaky.failures = failures
        raise OSError("storage is down")

    # In the long break, the next attempt works as soon as the database is back.
    broken = _once(refuse, live_app) if failures > 1 else refuse
    monkeypatch.setattr(live_app.state.storage, "upload", broken)
    song = await upload(samples["mp3"])
    if failures > 1:
        assert song["processing_status"] == "ready"
    else:
        assert (song["processing_status"], song["can_retry"]) == ("failed", True)


async def test_a_ready_song_stays_ready_when_cleaning_up_fails(
    live_app: FastAPI, samples: dict[str, Path], upload: Upload, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def refuse() -> None:
        raise OSError("the database is away")

    monkeypatch.setattr(live_app.state.processor, "run_deletions", refuse)
    song = await upload(samples["mp3"])
    assert song["processing_status"] == "ready"


@pytest.fixture
def replace(live_app: FastAPI, http: AsyncClient, editor: Headers) -> Upload:
    async def run(song_id: str, file: Path) -> dict[str, Any]:
        body = {
            "file_name": file.name, "content_type": "audio/mpeg", "size_bytes": file.stat().st_size,
        }  # fmt: skip
        url = f"{ADMIN}/{song_id}"
        started = await http.post(f"{url}/audio", json=body, headers=editor)
        assert started.status_code == 201, started.text
        link = started.json()["audio"]
        async with httpx.AsyncClient() as browser:
            await browser.put(link["url"], content=file.read_bytes(), headers=link["headers"])
        assert (await http.post(f"{url}/complete", headers=editor)).status_code == 202
        await live_app.state.processor.wait()
        song: dict[str, Any] = (await http.get(url, headers=editor)).json()
        return song

    return run


async def _audio(live_app: FastAPI, bucket: Any) -> tuple[Any, ...]:
    """Everything that decides what listeners hear."""
    async with live_app.state.sessions() as session:
        song = await session.scalar(select(Song))
    sound = bucket.Object(song.audio_key).get()["Body"].read()
    return song.audio_key, sound, song.duration_ms, song.source_sha256, song.stored_bytes


async def test_a_failed_replacement_leaves_the_old_audio(
    live_app: FastAPI, http: AsyncClient, bucket: Any, samples: dict[str, Path], editor: Headers,
    upload: Upload, replace: Upload, monkeypatch: pytest.MonkeyPatch, tmp_path: Path,
) -> None:  # fmt: skip
    song = await upload(samples["mp3"])
    files, before = _files(bucket), await _audio(live_app, bucket)

    fake = tmp_path / "fake.mp3"
    fake.write_bytes(b"MZ" + b"\0" * 500)
    assert (await replace(song["id"], fake))["failure_code"] == "invalid_file"
    assert (await _audio(live_app, bucket), _files(bucket)) == (before, files)

    with monkeypatch.context() as broken:

        async def refuse(*_: Any) -> None:
            raise OSError("the database is away")

        broken.setattr(live_app.state.processor, "_finish", refuse)
        broken.setattr("app.services.processing._SAVE_AGAIN_AFTER", ())
        failed = await replace(song["id"], samples["wav"])
    assert (failed["processing_status"], failed["can_retry"]) == ("failed", True)
    assert await _audio(live_app, bucket) == before

    await http.post(f"{ADMIN}/{song['id']}/retry", headers=editor)
    await live_app.state.processor.wait()
    after = await _audio(live_app, bucket)
    assert after[3] != before[3]
    assert _files(bucket) == {after[0]}  # Neither the old audio nor the failed attempt is left.
    assert (await http.delete(f"{ADMIN}/{song['id']}", headers=editor)).status_code == 204
    await live_app.state.processor.wait()
    assert _files(bucket) == set()


async def test_giving_up_a_replacement_removes_what_was_made(
    live_app: FastAPI, bucket: Any, samples: dict[str, Path], upload: Upload, replace: Upload,
    monkeypatch: pytest.MonkeyPatch,
) -> None:  # fmt: skip
    song = await upload(samples["mp3"])
    with monkeypatch.context() as broken:

        async def refuse(*_: Any) -> None:
            raise OSError("the database is away")

        broken.setattr(live_app.state.processor, "_finish", refuse)
        broken.setattr("app.services.processing._SAVE_AGAIN_AFTER", ())
        await replace(song["id"], samples["wav"])
    ready = await replace(song["id"], samples["flac"])
    assert ready["processing_status"] == "ready"
    assert _files(bucket) == {(await _audio(live_app, bucket))[0]}


async def _storage_is_exact(
    live_app: FastAPI, http: AsyncClient, editor: Headers, bucket: Any
) -> None:
    report = (await http.get("/api/v1/admin/storage", headers=editor)).json()
    assert report["used_bytes"] == sum(item.size for item in bucket.objects.all())
    async with live_app.state.sessions() as session:
        assert await session.scalar(select(StorageDeletion)) is None


async def test_no_file_is_forgotten_or_miscounted(
    live_app: FastAPI, http: AsyncClient, bucket: Any, samples: dict[str, Path], editor: Headers,
    upload: Upload, replace: Upload,
) -> None:  # fmt: skip
    song = await upload(samples["mp3"], samples["art"])
    await _storage_is_exact(live_app, http, editor, bucket)
    await replace(song["id"], samples["wav"])
    await _storage_is_exact(live_app, http, editor, bucket)

    # A replacement whose file arrived, but that was never finished.
    files = _files(bucket)
    url = f"{ADMIN}/{song['id']}"
    data = samples["flac"].read_bytes()
    body = {"file_name": "a.mp3", "content_type": "audio/mpeg", "size_bytes": len(data)}
    link = (await http.post(f"{url}/audio", json=body, headers=editor)).json()["audio"]
    async with httpx.AsyncClient() as browser:
        await browser.put(link["url"], content=data, headers=link["headers"])
    assert _files(bucket) != files
    async with live_app.state.sessions.begin() as session:
        await session.execute(update(Song).values(updated_at=datetime.now(UTC) - timedelta(days=2)))
    await live_app.state.processor.clean_up()
    assert _files(bucket) == files
    assert (await http.get(url, headers=editor)).json()["processing_status"] == "ready"
    await _storage_is_exact(live_app, http, editor, bucket)


async def test_deleting_an_artist_deletes_the_album_covers(
    live_app: FastAPI, http: AsyncClient, bucket: Any, samples: dict[str, Path], editor: Headers
) -> None:
    data = samples["art"].read_bytes()
    body = {"content_type": "image/png", "size_bytes": len(data)}
    image = (await http.post("/api/v1/admin/images", json=body, headers=editor)).json()
    async with httpx.AsyncClient() as browser:
        await browser.put(image["upload"]["url"], content=data, headers=image["upload"]["headers"])
    catalog = "/api/v1/admin/catalog"
    album = {"name": "Shore", "artist": "One", "image_id": image["id"]}
    assert (await http.post(f"{catalog}/albums", json=album, headers=editor)).status_code == 201
    artist = (await http.get(f"{catalog}/artists", headers=editor)).json()["items"][0]
    gone = await http.delete(f"{catalog}/artists/{artist['id']}", headers=editor)
    assert gone.status_code == 204
    await live_app.state.processor.wait()
    await live_app.state.processor.run_deletions()
    assert _files(bucket) == set()
    await _storage_is_exact(live_app, http, editor, bucket)


async def test_an_album_deleted_meanwhile_leaves_no_covers(
    live_app: FastAPI, bucket: Any, samples: dict[str, Path], upload: Upload,
    monkeypatch: pytest.MonkeyPatch,
) -> None:  # fmt: skip
    processor = live_app.state.processor
    convert = processor._convert

    async def slowly(job: Any) -> Any:
        result = await convert(job)
        async with live_app.state.sessions.begin() as session:
            await session.execute(delete(Album))
        return result

    monkeypatch.setattr(processor, "_convert", slowly)
    song = await upload(samples["tagged"], album="Tides")
    assert song["processing_status"] == "ready"
    assert _files(bucket) == {f"tracks/{song['id']}/128.m4a"}


async def test_abandoned_uploads_are_removed_while_the_server_runs(
    live_app: FastAPI, http: AsyncClient, samples: dict[str, Path], editor: Headers, start: Upload,
    monkeypatch: pytest.MonkeyPatch,
) -> None:  # fmt: skip
    monkeypatch.setattr("app.services.processing._TIDY_EVERY", timedelta(0), raising=False)
    old = await start(samples["mp3"])
    await live_app.state.processor.wait()
    async with live_app.state.sessions.begin() as session:
        past = datetime.now(UTC) - timedelta(days=2)
        await session.execute(update(Song).values(updated_at=past))
    await start(samples["wav"])
    await live_app.state.processor.wait()
    assert (await http.get(f"{ADMIN}/{old['song']['id']}", headers=editor)).status_code == 404
    report = (await http.get("/api/v1/admin/storage", headers=editor)).json()
    assert report["used_bytes"] == samples["wav"].stat().st_size
