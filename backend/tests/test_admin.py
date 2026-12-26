"""The admin beyond songs: numbers, listeners, content, messages and settings."""

import csv
import io
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select, update

from app.core.config import Settings
from app.models import (
    Album,
    AppSession,
    Artist,
    AuditEntry,
    Broadcast,
    Genre,
    HomeSection,
    PasswordResetToken,
    PlayEvent,
    ProcessingStatus,
    PublishStatus,
    Role,
    SectionKind,
    Song,
    User,
)
from app.schemas.admin import Period
from app.services.mail import Mailer
from app.services.reports import ZONE, peak_hour, spans
from app.services.users import device_name
from app.web import serve_web
from tests.conftest import PASSWORD, Headers, LoginAs

pytestmark = pytest.mark.integration
API = "/api/v1"
ADMIN = f"{API}/admin"

type AddSong = Callable[..., Awaitable[str]]


@pytest.fixture
async def owner(login_as: LoginAs) -> Headers:
    return await login_as(Role.owner)


@pytest.fixture
async def listener(login_as: LoginAs) -> Headers:
    return await login_as(Role.user)


@pytest.fixture
def add_song(live_app: FastAPI) -> AddSong:
    async def add(title: str, artist: str = "Nadia Vance", **fields: Any) -> str:
        async with live_app.state.sessions.begin() as session:
            found = await session.scalar(select(Artist).where(Artist.name == artist))
            if found is None:
                found = Artist(name=artist)
                session.add(found)
                await session.flush()
            if album := fields.pop("album", None):
                row = Album(title=album, artist_id=found.id)
                session.add(row)
                await session.flush()
                fields["album_id"] = row.id
            values: dict[str, Any] = {
                "publish_status": PublishStatus.published,
                "processing_status": ProcessingStatus.ready,
                "duration_ms": 180_000,
                "audio_key": f"tracks/{title}/128.m4a",
                "search_text": f"{title} {artist}",
            }
            song = Song(title=title, artist_id=found.id, **(values | fields))
            session.add(song)
            await session.flush()
            return str(song.id)

    return add


@pytest.fixture
def picture(http: AsyncClient, owner: Headers, samples: Any) -> Callable[[], Awaitable[str]]:
    """Upload a picture the way the browser does, and return its ID."""

    async def upload() -> str:
        content = samples["art"].read_bytes()
        body = {"content_type": "image/png", "size_bytes": len(content)}
        started = (await http.post(f"{ADMIN}/images", json=body, headers=owner)).json()
        async with httpx.AsyncClient() as browser:
            link = started["upload"]
            sent = await browser.put(link["url"], content=content, headers=link["headers"])
            assert sent.is_success
        return str(started["id"])

    return upload


async def user_id(http: AsyncClient, headers: Headers) -> str:
    return str((await http.get(f"{API}/me", headers=headers)).json()["id"])


async def get(http: AsyncClient, headers: Headers, path: str, **params: Any) -> Any:
    response = await http.get(f"{ADMIN}{path}", headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()


async def actions(live_app: FastAPI) -> list[str]:
    async with live_app.state.sessions() as session:
        return list(await session.scalars(select(AuditEntry.action).order_by(AuditEntry.id)))


async def add_play(live_app: FastAPI, user: str, song: str, at: datetime, **fields: Any) -> None:
    values: dict[str, Any] = {"played_ms": 60_000, "counted": True} | fields
    async with live_app.state.sessions.begin() as session:
        session.add(
            PlayEvent(
                client_event_id=uuid4(),
                user_id=UUID(user),
                song_id=UUID(song),
                started_at=at,
                **values,
            )
        )


async def add_visit(live_app: FastAPI, user: str, at: datetime, minutes: int, device: str) -> None:
    async with live_app.state.sessions.begin() as session:
        session.add(
            AppSession(
                user_id=UUID(user),
                device_type=device,
                started_at=at,
                last_seen_at=at + timedelta(minutes=minutes),
                active_ms=minutes * 60_000,
            )
        )


# Numbers


def test_days_start_at_midnight_in_india() -> None:
    # 20:00 in London on the 1st is already 01:30 on the 2nd in Kolkata.
    now = datetime(2026, 3, 1, 20, 0, tzinfo=UTC)
    today, yesterday = spans(Period.today, now)
    assert today.start == datetime(2026, 3, 2, tzinfo=ZONE)
    assert yesterday is not None
    assert (yesterday.start, yesterday.end) == (
        datetime(2026, 3, 1, tzinfo=ZONE),
        now - timedelta(days=1),
    )
    week, _ = spans(Period.week, now)
    assert week.start == datetime(2026, 2, 24, tzinfo=ZONE)
    assert spans(Period.all, now)[1] is None


def test_peak_hour() -> None:
    table = [[0] * 24 for _ in range(7)]
    assert peak_hour(table) is None
    table[2][20], table[4][21], table[6][22], table[0][3] = 5, 6, 4, 9
    assert peak_hour(table) == 20


async def test_dashboard_counts_real_plays_and_visits(
    live_app: FastAPI, http: AsyncClient, owner: Headers, listener: Headers, add_song: AddSong
) -> None:
    me, boss = await user_id(http, listener), await user_id(http, owner)
    song, other = await add_song("Low Tide"), await add_song("High Tide")
    now = datetime.now(UTC)
    await add_play(live_app, me, song, now)
    await add_play(live_app, me, song, now, played_ms=5_000, counted=False, skipped=True)
    await add_play(live_app, boss, other, now)
    await add_play(live_app, me, song, now)
    await add_play(live_app, me, song, now - timedelta(days=7, hours=1), played_ms=60_000)
    await add_visit(live_app, me, now, 30, "android")

    board = await get(http, owner, "/dashboard", period="7d")
    assert board["total_users"]["value"] == 2
    assert board["active_users"] == {"value": 2, "change": 100.0}
    assert board["songs_played"] == {"value": 3, "change": 200.0}
    assert board["listening_ms"]["value"] == 185_000
    assert board["average_ms"]["value"] == 15 * 60_000
    assert board["signups"] == {"value": 2, "change": None}
    assert len(board["plays_per_day"]) == 7
    assert board["plays_per_day"][-1] == {
        "day": now.astimezone(ZONE).date().isoformat(),
        "value": 3,
    }
    assert [(s["title"], s["plays"]) for s in board["top_songs"]] == [
        ("Low Tide", 2),
        ("High Tide", 1),
    ]
    activity = await get(http, owner, "/activity")
    assert {item["kind"] for item in activity} == {"played", "signed_up"}


async def test_plays_are_grouped_by_the_day_in_india(
    live_app: FastAPI, http: AsyncClient, owner: Headers, add_song: AddSong
) -> None:
    boss, song = await user_id(http, owner), await add_song("Low Tide")
    midnight = datetime.now(ZONE).replace(hour=0, minute=0, second=0, microsecond=0)
    # Ten minutes apart, on two different days in India, and on one in UTC.
    await add_play(live_app, boss, song, midnight - timedelta(minutes=5))
    await add_play(live_app, boss, song, midnight - timedelta(days=1) + timedelta(minutes=5))
    await add_play(live_app, boss, song, midnight - timedelta(days=1, minutes=5))
    days = (await get(http, owner, "/dashboard", period="7d"))["plays_per_day"]
    assert [day["value"] for day in days][-3:] == [1, 2, 0]
    report = await get(http, owner, "/analytics", period="7d")
    hours = [sum(day[hour] for day in report["plays_by_hour"]) for hour in range(24)]
    assert (hours[0], hours[23]) == (1, 2)


async def test_analytics(
    live_app: FastAPI, http: AsyncClient, owner: Headers, listener: Headers, add_song: AddSong
) -> None:
    me, boss = await user_id(http, listener), await user_id(http, owner)
    async with live_app.state.sessions.begin() as session:
        genre = Genre(name="Ambient", slug="ambient")
        session.add(genre)
        await session.flush()
        genre_id = genre.id
    song = await add_song("Low Tide", genre_id=genre_id)
    skipped = await add_song("Loud Tide", artist="=Formula")
    now = datetime.now(UTC)
    for days in (0, 1):
        await add_visit(live_app, me, now - timedelta(days=days), 5, "ios")
        await add_play(live_app, me, song, now - timedelta(days=days))
    await add_visit(live_app, boss, now, 5, "web")
    await add_play(live_app, me, skipped, now, counted=True)
    for _ in range(2):
        await add_play(live_app, me, skipped, now, counted=False, skipped=True, played_ms=900)
    for term in ("Deep  Sea", "deep sea", "whales"):
        sent = await http.post(f"{API}/search/misses", json={"term": term}, headers=listener)
        assert sent.status_code == 204

    report = await get(http, owner, "/analytics", period="30d")
    assert (report["returning"], report["returning_change"]) == (50.0, None)
    assert report["devices"] == [
        {"device": "ios", "share": 66.7},
        {"device": "web", "share": 33.3},
    ]
    assert report["top_genres"] == [{"name": "Ambient", "share": 66.7}]
    assert report["top_artists"][0]["name"] == "Nadia Vance"
    assert report["top_artists"][0]["genre"] == "Ambient"
    assert [(s["title"], s["skips"], s["rate"]) for s in report["most_skipped"]] == [
        ("Loud Tide", 2, 66.7)
    ]
    assert report["search_misses"] == [
        {"term": "deep sea", "count": 2},
        {"term": "whales", "count": 1},
    ]
    for period in ("today", "90d", "all"):
        await get(http, owner, "/analytics", period=period)

    export = await http.get(f"{ADMIN}/analytics.csv", params={"period": "30d"}, headers=owner)
    assert export.headers["content-type"].startswith("text/csv")
    rows = list(csv.reader(io.StringIO(export.text.lstrip("\ufeff"))))
    assert ["Songs played", "", "3"] in rows
    # Must not run as a formula in a spreadsheet.
    assert ["Artists (plays)", "'=Formula", "1"] in rows


# Listeners


async def test_user_list_and_details(
    live_app: FastAPI, http: AsyncClient, owner: Headers, listener: Headers, add_song: AddSong
) -> None:
    me, song = await user_id(http, listener), await add_song("Low Tide")
    now = datetime.now(UTC)
    await add_visit(live_app, me, now, 20, "android")
    await add_visit(live_app, me, now, 40, "web")
    await add_play(live_app, me, song, now, completed=True)
    await http.post(f"{API}/playlists", json={"title": "Mine"}, headers=listener)

    async def ids(**params: str) -> list[str]:
        return [row["id"] for row in (await get(http, owner, "/users", **params))["items"]]

    assert await ids(show="active_today") == [me]
    assert await ids(q="USER@example") == [me]
    assert await ids(q="%") == []
    assert len(await ids(show="new")) == 2
    old = now - timedelta(days=60)
    async with live_app.state.sessions.begin() as session:
        await session.execute(update(User).values(created_at=old))
    assert me not in await ids(show="inactive")
    assert len(await ids(show="inactive")) == 1

    page = await get(http, owner, "/users", limit=1)
    following = await get(http, owner, "/users", limit=1, cursor=page["next_cursor"])
    assert page["items"][0]["id"] != following["items"][0]["id"]
    assert following["next_cursor"] is None

    user = await get(http, owner, f"/users/{me}")
    assert (user["songs_played"], user["listening_ms"]) == (1, 60_000)
    assert (user["app_ms"], user["average_session_ms"]) == (3_600_000, 1_800_000)
    assert user["ms_per_day"][-1]["value"] == 3_600_000
    assert (user["state"], len(user["devices"])) == ("active", 1)
    assert [item["title"] for item in user["top_songs"]] == ["Low Tide"]
    assert [item["title"] for item in user["playlists"]] == ["Mine"]
    plays = await get(http, owner, f"/users/{me}/plays")
    assert [(p["title"], p["completed"]) for p in plays["items"]] == [("Low Tide", True)]
    # Arrives last, but was heard first.
    await add_play(live_app, me, song, now - timedelta(days=3), played_ms=1_000)
    page = await get(http, owner, f"/users/{me}/plays", limit=1)
    assert page["items"] == plays["items"]
    older = await get(http, owner, f"/users/{me}/plays", limit=1, cursor=page["next_cursor"])
    assert ([p["played_ms"] for p in older["items"]], older["next_cursor"]) == ([1_000], None)
    visits = await get(http, owner, f"/users/{me}/visits")
    assert {visit["device"] for visit in visits} == {"android", "web"}


async def test_blocking_deleting_and_messages(
    live_app: FastAPI, http: AsyncClient, owner: Headers, listener: Headers
) -> None:
    me, boss = await user_id(http, listener), await user_id(http, owner)
    url = f"{ADMIN}/users/{me}"
    message = {"title": "Hello", "body": "Welcome to Music"}
    assert (await http.post(f"{url}/message", json=message, headers=owner)).status_code == 204
    inbox = (await http.get(f"{API}/notifications", headers=listener)).json()
    assert [(item["title"], item["is_read"]) for item in inbox] == [("Hello", False)]

    blocked = await http.patch(f"{url}/status", json={"status": "blocked"}, headers=owner)
    assert blocked.status_code == 204
    assert (await http.get(f"{API}/me", headers=listener)).status_code == 401
    reset = await http.post(f"{url}/password-reset", headers=owner)
    assert reset.status_code == 409
    await http.patch(f"{url}/status", json={"status": "active"}, headers=owner)
    login = {"email": "user@example.com", "password": PASSWORD}
    assert (await http.post(f"{API}/auth/login", json=login)).status_code == 200

    reset = await http.post(f"{url}/password-reset", headers=owner)
    assert (reset.status_code, reset.text) == (202, "null")
    async with live_app.state.sessions() as session:
        assert await session.scalar(select(PasswordResetToken.user_id)) == UUID(me)

    for path in (f"{ADMIN}/users/{boss}/status", f"{ADMIN}/users/{boss}"):
        method = "PATCH" if path.endswith("status") else "DELETE"
        body = {"status": "blocked"} if method == "PATCH" else None
        refused = await http.request(method, path, json=body, headers=owner)
        assert refused.json()["code"] == "protected_account"
    assert (await http.delete(url, headers=owner)).status_code == 204
    assert (await http.get(url, headers=owner)).status_code == 404
    assert await actions(live_app) == [
        "user.message_sent",
        "user.blocked",
        "user.unblocked",
        "user.password_reset_sent",
        "user.deleted",
    ]


async def test_invites_prove_the_address(
    live_app: FastAPI, http: AsyncClient, owner: Headers, listener: Headers
) -> None:
    async def invite(email: str) -> int:
        body = {"email": email, "role": "editor"}
        return (await http.post(f"{ADMIN}/team", json=body, headers=owner)).status_code

    assert await invite("new@example.com") == 202
    # Somebody may have signed up with an address that is not theirs. Their login must end.
    assert await invite("user@example.com") == 202
    assert (await http.get(f"{API}/me", headers=listener)).status_code == 401
    login = {"email": "user@example.com", "password": PASSWORD}
    assert (await http.post(f"{API}/auth/login", json=login)).status_code == 401
    assert await invite("owner@example.com") == 409
    team = await get(http, owner, "/team")
    assert [member["role"] for member in team] == ["owner", "editor", "editor"]
    log = await get(http, owner, "/audit-log")
    assert log["items"][0]["details"] == {"role": "editor"}


# Songs


async def test_song_list_search_sort_and_bulk(
    live_app: FastAPI, http: AsyncClient, owner: Headers, listener: Headers, add_song: AddSong
) -> None:
    boss = await user_id(http, owner)
    quiet, loud = await add_song("Quiet"), await add_song("Loud")
    past = datetime.now(UTC) - timedelta(minutes=1)
    due = await add_song("Due", publish_status=PublishStatus.scheduled, publish_at=past)
    await add_play(live_app, boss, quiet, datetime.now(UTC))

    async def titles(**params: Any) -> list[str]:
        return [song["title"] for song in (await get(http, owner, "/songs", **params))["items"]]

    assert (await titles(sort="most_played"))[0] == "Quiet"
    assert await titles(sort="title") == ["Due", "Loud", "Quiet"]
    assert await titles(q="qui") == ["Quiet"]
    # Its time has come, so it is published everywhere.
    assert "Due" in await titles(publish_status="published")
    assert await titles(publish_status="scheduled") == []
    page = await get(http, owner, "/songs", limit=2)
    assert (page["total"], len(page["items"])) == (3, 2)
    rest = await get(http, owner, "/songs", limit=2, cursor=page["next_cursor"])
    assert (len(rest["items"]), rest["next_cursor"]) == (1, None)

    async def bulk(action: str, *ids: str) -> int:
        body = {"action": action, "song_ids": ids}
        response = await http.post(f"{ADMIN}/songs/bulk", json=body, headers=owner)
        return int(response.json()["changed"])

    assert await bulk("hide", loud, due) == 2
    assert (await http.get(f"{API}/songs/{loud}", headers=listener)).status_code == 404
    assert await bulk("publish", loud) == 1
    assert (await http.get(f"{API}/songs/{loud}", headers=listener)).status_code == 200
    assert await bulk("delete", loud, due, str(uuid4())) == 2
    assert await titles() == ["Quiet"]
    assert (await actions(live_app)).count("song.deleted") == 2


@pytest.fixture
def replace(live_app: FastAPI, http: AsyncClient, owner: Headers) -> Callable[..., Awaitable[Any]]:
    async def run(song_id: str, file: Path) -> Any:
        url = f"{ADMIN}/songs/{song_id}"
        body = {
            "file_name": file.name,
            "content_type": "audio/mpeg",
            "size_bytes": file.stat().st_size,
        }
        started = await http.post(f"{url}/audio", json=body, headers=owner)
        assert started.status_code == 201, started.text
        assert started.json()["song"]["is_playable"]
        async with httpx.AsyncClient() as browser:
            link = started.json()["audio"]
            await browser.put(link["url"], content=file.read_bytes(), headers=link["headers"])
        await http.post(f"{url}/complete", headers=owner)
        await live_app.state.processor.wait()
        return (await http.get(url, headers=owner)).json()

    return run


async def test_replacing_audio_never_silences_a_song(
    http: AsyncClient,
    owner: Headers,
    listener: Headers,
    add_song: AddSong,
    replace: Callable[..., Awaitable[Any]],
    samples: Any,
    bucket: Any,
) -> None:
    song_id = await add_song("Low Tide")
    song = await replace(song_id, samples["mp3"])
    assert song["processing_status"] == "ready"
    assert 2_500 < song["duration_ms"] < 3_500
    files = {item.key for item in bucket.objects.all()}
    assert [key.split("/")[:2] for key in files] == [["tracks", song_id]]

    song = await replace(song_id, samples["art"])
    assert (song["processing_status"], song["failure_code"]) == ("failed", "invalid_file")
    assert {item.key for item in bucket.objects.all()} == files
    stream = await http.post(f"{API}/songs/{song_id}/stream", headers=listener)
    assert stream.status_code == 200


async def test_artwork_and_feature_on_home(
    live_app: FastAPI,
    http: AsyncClient,
    owner: Headers,
    listener: Headers,
    add_song: AddSong,
    picture: Callable[[], Awaitable[str]],
    bucket: Any,
) -> None:
    async with live_app.state.sessions.begin() as session:
        session.add(HomeSection(kind=SectionKind.new_releases, title="New", position=0))
    old, new = await add_song("Old"), await add_song("New")
    url = f"{ADMIN}/songs/{old}"
    first, second = await picture(), await picture()
    body = {"image_id": first, "feature_on_home": True}
    song = (await http.patch(url, json=body, headers=owner)).json()
    assert song["artwork"] and song["feature_on_home"]
    home = (await http.get(f"{API}/home", headers=listener)).json()
    assert [item["title"] for item in home[0]["songs"]] == ["Old", "New"]
    assert new

    used = await http.patch(url, json={"image_id": first}, headers=owner)
    assert used.status_code == 409
    await http.patch(url, json={"image_id": second, "feature_on_home": False}, headers=owner)
    await live_app.state.processor.wait()
    kept = {item.key for item in bucket.objects.all()}
    assert kept == {f"covers/{second}/{size}.webp" for size in (128, 320, 640)}
    assert (await get(http, owner, "/storage"))["used_bytes"] > 0
    await http.delete(url, headers=owner)
    await live_app.state.processor.wait()
    assert not list(bucket.objects.all())
    assert (await get(http, owner, "/storage"))["used_bytes"] == 0


# Artists, albums, genres, playlists and Home


async def test_catalog(
    live_app: FastAPI, http: AsyncClient, owner: Headers, add_song: AddSong
) -> None:
    song = await add_song("Low Tide", artist="Nadia Vance", album="Shore")
    await add_song("High Tide", artist="Nadia  Vanse", album="shore")
    url = f"{ADMIN}/catalog/artists"
    pairs = await get(http, owner, "/catalog/artists/duplicates")
    assert [{item["name"] for item in pair} for pair in pairs] == [{"Nadia Vance", "Nadia  Vanse"}]
    artists = {a["name"]: a for a in (await get(http, owner, "/catalog/artists"))["items"]}
    keep, extra = artists["Nadia Vance"]["id"], artists["Nadia  Vanse"]["id"]

    in_use = await http.delete(f"{url}/{extra}", headers=owner)
    assert in_use.json()["code"] == "in_use"
    taken = await http.patch(f"{url}/{extra}", json={"name": "NADIA VANCE"}, headers=owner)
    assert taken.json()["code"] == "name_taken"
    merged = await http.post(
        f"{url}/merge", json={"keep_id": keep, "merge_ids": [extra]}, headers=owner
    )
    assert (merged.json()["song_count"], merged.json()["album_count"]) == (2, 1)

    # A new name is found by the search at once.
    await http.patch(f"{url}/{keep}", json={"name": "Mira Sol"}, headers=owner)
    found = await http.get(f"{API}/search", params={"q": "mira"}, headers=owner)
    assert len(found.json()["songs"]) == 2

    album = (await get(http, owner, "/catalog/albums", q="mira"))["items"][0]
    assert (album["name"], album["artist"], album["song_count"]) == ("Shore", "Mira Sol", 2)
    albums = f"{ADMIN}/catalog/albums"
    assert (await http.delete(f"{albums}/{album['id']}", headers=owner)).status_code == 204
    assert (await get(http, owner, f"/songs/{song}"))["album"] is None
    needs_artist = await http.post(albums, json={"name": "Reef"}, headers=owner)
    assert needs_artist.json()["code"] == "artist_needed"
    created = await http.post(albums, json={"name": "Reef", "artist": "mira sol"}, headers=owner)
    assert created.json()["artist"] == "Mira Sol"

    genres = f"{ADMIN}/catalog/genres"
    genre = (await http.post(genres, json={"name": "தமிழ் Indie"}, headers=owner)).json()
    slugs = [g["slug"] for g in (await http.get(f"{API}/genres", headers=owner)).json()]
    assert len(slugs) == 1
    assert slugs[0].endswith("indie")
    assert (await http.delete(f"{genres}/{genre['id']}", headers=owner)).status_code == 204
    log = await actions(live_app)
    assert {"artist.merged", "artist.updated", "album.deleted", "genre.created"} <= set(log)


async def test_official_playlists(
    http: AsyncClient,
    owner: Headers,
    listener: Headers,
    add_song: AddSong,
    picture: Callable[[], Awaitable[str]],
) -> None:
    songs = [await add_song(title) for title in ("One", "Two", "Three")]
    body: dict[str, Any] = {"title": "Late", "song_ids": songs, "image_id": await picture()}
    saved = (await http.post(f"{ADMIN}/playlists", json=body, headers=owner)).json()
    path = f"{API}/playlists/{saved['id']}"
    assert (await http.get(path, headers=listener)).status_code == 404

    body = {"title": "Late", "song_ids": songs[::-1], "is_public": True}
    saved = (await http.put(f"{ADMIN}/playlists/{saved['id']}", json=body, headers=owner)).json()
    assert saved["artwork"]
    shown = (await http.get(path, headers=listener)).json()
    assert [song["title"] for song in shown["songs"]] == ["Three", "Two", "One"]
    assert (await get(http, owner, "/playlists"))[0]["song_count"] == 3
    gone = await http.delete(f"{ADMIN}/playlists/{saved['id']}", headers=owner)
    assert gone.status_code == 204
    assert await get(http, owner, "/playlists") == []


async def test_home_manager(
    live_app: FastAPI,
    http: AsyncClient,
    owner: Headers,
    listener: Headers,
    add_song: AddSong,
    picture: Callable[[], Awaitable[str]],
) -> None:
    async with live_app.state.sessions.begin() as session:
        for position, kind in enumerate(("recently_played", "trending", "new_releases")):
            session.add(HomeSection(kind=SectionKind(kind), title=kind, position=position))
    song = await add_song("Low Tide")
    personal, trending, new = [s["id"] for s in (await get(http, owner, "/home"))["sections"]]

    async def kinds() -> list[str]:
        home = await http.get(f"{API}/home", headers=listener)
        return [section["kind"] for section in home.json()]

    assert await kinds() == ["new_releases"]
    section = f"{ADMIN}/home/sections"
    await http.patch(f"{section}/{trending}", json={"pinned_ids": [song]}, headers=owner)
    assert await kinds() == ["trending", "new_releases"]
    refused = await http.patch(f"{section}/{personal}", json={"pinned_ids": [song]}, headers=owner)
    assert refused.json()["code"] == "not_pinnable"
    order = {"section_ids": [new, trending, personal]}
    await http.put(f"{ADMIN}/home/order", json=order, headers=owner)
    assert await kinds() == ["new_releases", "trending"]
    await http.patch(f"{section}/{new}", json={"is_enabled": False}, headers=owner)
    assert await kinds() == ["trending"]
    stale = await http.put(f"{ADMIN}/home/order", json={"section_ids": [new]}, headers=owner)
    assert stale.status_code == 409

    banner = f"{API}/home/banner"
    assert (await http.get(banner, headers=listener)).json() is None
    body = {"title": "Night Sessions", "image_id": await picture()}
    await http.put(f"{ADMIN}/home/banner", json=body, headers=owner)
    shown = (await http.get(banner, headers=listener)).json()
    assert shown["title"] == "Night Sessions"
    async with httpx.AsyncClient() as browser:
        assert (await browser.get(shown["image"])).headers["content-type"] == "image/webp"
    await http.delete(f"{ADMIN}/home/banner", headers=owner)
    assert (await http.get(banner, headers=listener)).json() is None


# Messages, requests and settings


async def test_broadcasts(
    live_app: FastAPI, http: AsyncClient, owner: Headers, listener: Headers
) -> None:
    await add_visit(live_app, await user_id(http, listener), datetime.now(UTC), 5, "web")
    url = f"{ADMIN}/notifications"

    async def send(audience: str, **fields: Any) -> dict[str, Any]:
        body = {"title": f"For {audience}", "body": "Hello", "audience": audience} | fields
        response = await http.post(url, json=body, headers=owner)
        assert response.status_code == 201, response.text
        sent: dict[str, Any] = response.json()
        return sent

    assert (await send("all"))["recipients"] == 2
    assert (await send("active"))["recipients"] == 1
    assert (await send("inactive"))["recipients"] == 1
    soon = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    later = await send("all", title="Later", send_at=soon)
    assert (later["delivered"], later["recipients"]) == (False, 0)

    unread = f"{API}/notifications/unread"
    assert (await http.get(unread, headers=listener)).json() == {"count": 2}
    await http.post(f"{API}/notifications/read", headers=listener)
    assert (await http.get(unread, headers=listener)).json() == {"count": 0}
    history = {item["title"]: item for item in await get(http, owner, "/notifications")}
    assert (history["For all"]["opened"], history["For inactive"]["opened"]) == (1, 0)

    # Its time comes. Whoever looks next receives it, once.
    async with live_app.state.sessions.begin() as session:
        await session.execute(
            update(Broadcast)
            .where(Broadcast.id == UUID(later["id"]))
            .values(send_at=datetime.now(UTC))
        )
    for _ in range(2):
        assert (await http.get(unread, headers=listener)).json() == {"count": 1}
    assert (await http.delete(f"{url}/{later['id']}", headers=owner)).status_code == 409
    waiting = await send("all", send_at=soon)
    assert (await http.delete(f"{url}/{waiting['id']}", headers=owner)).status_code == 204


async def test_requests(
    http: AsyncClient, owner: Headers, listener: Headers, add_song: AddSong
) -> None:
    song = await add_song("Low Tide")
    bodies: list[dict[str, Any]] = [
        {"kind": "song", "song_title": "Reef", "artist_name": "Mira Sol", "message": "Please"},
        {"kind": "report", "song_id": song, "message": "The ending is cut off"},
        {"kind": "feedback", "message": "Lovely"},
    ]
    for body in bodies:
        sent = await http.post(f"{API}/requests", json=body, headers=listener)
        assert sent.status_code == 204, sent.text
    empty = await http.post(f"{API}/requests", json={"kind": "feedback"}, headers=listener)
    assert empty.status_code == 422
    assert await get(http, owner, "/requests/count") == {"new": 3}
    report = (await get(http, owner, "/requests", kind="report"))["items"][0]
    assert (report["song_title"], report["user_name"]) == ("Low Tide", "User")
    url = f"{ADMIN}/requests/{report['id']}"
    changed = await http.patch(url, json={"status": "resolved"}, headers=owner)
    assert changed.json()["status"] == "resolved"
    assert (await get(http, owner, "/requests", kind="report", status="new"))["items"] == []


async def test_settings(
    http: AsyncClient, owner: Headers, listener: Headers, picture: Callable[[], Awaitable[str]]
) -> None:
    url = f"{ADMIN}/settings"
    assert (await http.get(f"{API}/app-config")).json() == {
        "app_name": "Music",
        "logo": None,
        "allow_signups": True,
        "maintenance_mode": False,
        "sends_email": True,
    }
    body = {"allow_signups": False, "upload_max_mb": 50, "logo_id": await picture()}
    saved = (await http.patch(url, json=body, headers=owner)).json()
    assert (saved["upload_max_mb"], saved["app_name"]) == (50, "Music")
    assert saved["logo"]
    new = {"email": "late@example.com", "password": PASSWORD, "display_name": "Late"}
    signup = await http.post(f"{API}/auth/signup", json=new)
    assert signup.json()["code"] == "signups_closed"

    await http.patch(url, json={"maintenance_mode": True}, headers=owner)
    locked = await http.get(f"{API}/home", headers=listener)
    assert (locked.status_code, locked.json()["code"]) == (503, "maintenance")
    assert (await http.get(f"{API}/home", headers=owner)).status_code == 200
    await http.patch(url, json={"maintenance_mode": False}, headers=owner)
    assert (await http.get(f"{API}/home", headers=listener)).status_code == 200


@pytest.mark.parametrize(
    ("user_agent", "name"),
    [
        ("Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36 Edg/140.0", "Edge on Windows"),
        ("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/604.1", "Safari on iPhone"),
        ("Mozilla/5.0 (Linux; Android 16) Chrome/140.0 Mobile Safari/537.36", "Chrome on Android"),
        ("python-httpx/0.29", "Unknown device"),
        (None, "Unknown device"),
    ],
)
def test_device_names(user_agent: str | None, name: str) -> None:
    assert device_name(user_agent) == name


async def test_moving_an_album_to_an_artist_who_has_that_title(
    http: AsyncClient, owner: Headers
) -> None:
    albums = f"{ADMIN}/catalog/albums"
    await http.post(albums, json={"name": "Shore", "artist": "One"}, headers=owner)
    other = (await http.post(albums, json={"name": "shore", "artist": "Two"}, headers=owner)).json()
    url = f"{albums}/{other['id']}"
    moved = await http.patch(url, json={"artist": "One"}, headers=owner)
    assert (moved.status_code, moved.json()["code"]) == (409, "name_taken")
    # Both changed at once is fine when the pair is free.
    both = await http.patch(url, json={"artist": "One", "name": "Reef"}, headers=owner)
    assert (both.status_code, both.json()["artist"]) == (200, "One")
    await http.post(albums, json={"name": "Kelp", "artist": "One"}, headers=owner)
    away = await http.patch(url, json={"artist": "Three", "name": "Kelp"}, headers=owner)
    assert (away.status_code, away.json()["artist"]) == (200, "Three")


async def test_a_blocked_owner_does_not_count(
    live_app: FastAPI, http: AsyncClient, owner: Headers, listener: Headers
) -> None:
    me, boss = await user_id(http, listener), await user_id(http, owner)
    role = f"{ADMIN}/users/{me}/role"
    status = f"{ADMIN}/users/{me}/status"
    await http.patch(status, json={"status": "blocked"}, headers=owner)
    refused = await http.patch(role, json={"role": "owner"}, headers=owner)
    assert refused.status_code == 409

    # Made by an older version of the app: an owner who is blocked.
    async with live_app.state.sessions.begin() as session:
        await session.execute(update(User).where(User.id == UUID(me)).values(role=Role.owner))
    last = await http.patch(f"{ADMIN}/users/{boss}/role", json={"role": "user"}, headers=owner)
    assert last.json()["code"] == "last_owner"
    assert (await http.patch(role, json={"role": "user"}, headers=owner)).is_success
    assert (await http.patch(status, json={"status": "active"}, headers=owner)).is_success


async def test_without_email_nobody_waits_for_a_link(
    http: AsyncClient, owner: Headers, listener: Headers, live_settings: Settings
) -> None:
    person = await user_id(http, listener)
    live_settings.environment = "production"
    assert (await http.get(f"{API}/app-config")).json()["sends_email"] is False
    invite = {"email": "new@example.com", "display_name": "New", "role": "viewer"}
    for path, body in (
        ("/auth/password/forgot", {"email": "user@example.com"}),
        ("/admin/team", invite),
        (f"/admin/users/{person}/password-reset", None),
    ):
        answer = await http.post(f"{API}{path}", json=body, headers=owner)
        assert (path, answer.json().get("code")) == (path, "email_not_set_up")


async def test_the_saved_name_reaches_emails_and_the_install_name(
    live_app: FastAPI,
    http: AsyncClient,
    owner: Headers,
    live_settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    file = tmp_path / "manifest.webmanifest"
    file.write_text('{"name": "Old", "short_name": "Old", "display": "standalone"}')
    (tmp_path / "index.html").write_text("page")
    serve_web(live_app, tmp_path)
    sent: list[EmailMessage] = []
    live_settings.smtp_host = "smtp.example.com"
    mailer = Mailer(live_settings)
    monkeypatch.setattr(mailer, "_send", sent.append)
    live_app.state.mailer = mailer

    for name in ("Music", "Raaga Room"):
        saved = await http.patch(f"{ADMIN}/settings", json={"app_name": name}, headers=owner)
        assert saved.status_code == 200
        shown = await http.get("/manifest.webmanifest")
        assert shown.json() == {"name": name, "short_name": name, "display": "standalone"}
        assert shown.headers["Content-Type"].startswith("application/manifest+json")
        await http.post(f"{API}/auth/password/forgot", json={"email": "owner@example.com"})
        assert sent[-1]["Subject"] == f"Reset your {name} password"
        assert sent[-1]["From"] == f"{name} <no-reply@localhost>"
