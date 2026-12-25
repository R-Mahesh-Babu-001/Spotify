from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select

from app.models import (
    AppSession,
    Artist,
    PlayEvent,
    Playlist,
    ProcessingStatus,
    PublishStatus,
    Role,
    Song,
)
from app.services.events import counts_as_play
from app.services.library import MAX_PLAYLISTS
from app.services.lyrics import parse_lyrics
from tests.conftest import Headers, LoginAs

API = "/api/v1"
type AddSong = Callable[..., Awaitable[str]]


@pytest.fixture
async def listener(login_as: LoginAs) -> Headers:
    return await login_as(Role.user)


@pytest.fixture
async def other(login_as: LoginAs) -> Headers:
    return await login_as(Role.owner)


@pytest.fixture
def add_song(live_app: FastAPI) -> AddSong:
    async def add(title: str, **fields: Any) -> str:
        async with live_app.state.sessions.begin() as session:
            artist = await session.scalar(select(Artist).where(Artist.name == "Nadia Vance"))
            if artist is None:
                artist = Artist(name="Nadia Vance")
                session.add(artist)
                await session.flush()
            values: dict[str, Any] = {
                "publish_status": PublishStatus.published,
                "processing_status": ProcessingStatus.ready,
                "duration_ms": 180_000,
                "audio_key": f"tracks/{title}/128.m4a",
            }
            song = Song(title=title, artist_id=artist.id, search_text=title, **(values | fields))
            session.add(song)
            await session.flush()
            return str(song.id)

    return add


async def titles(http: AsyncClient, path: str, headers: Headers) -> list[str]:
    response = await http.get(API + path, headers=headers)
    assert response.status_code == 200, response.text
    return [song["title"] for song in response.json()["songs"]]


async def new_playlist(http: AsyncClient, headers: Headers, *songs: str, **fields: Any) -> str:
    body = {"title": "Slow Sunday"} | fields
    response = await http.post(f"{API}/playlists", json=body, headers=headers)
    assert response.status_code == 201, response.text
    path = f"/playlists/{response.json()['id']}"
    for song_id in songs:
        added = await http.post(f"{API}{path}/songs", json={"song_id": song_id}, headers=headers)
        assert added.status_code == 204
    return path


@pytest.mark.integration
async def test_likes(
    http: AsyncClient, listener: Headers, other: Headers, add_song: AddSong
) -> None:
    first, second = await add_song("First"), await add_song("Second")
    draft = await add_song("Draft", publish_status=PublishStatus.draft)
    for song_id in (first, second, second):
        assert (await http.put(f"{API}/likes/{song_id}", headers=listener)).status_code == 204
    assert (await http.put(f"{API}/likes/{draft}", headers=listener)).status_code == 404
    assert await titles(http, "/likes", listener) == ["Second", "First"]
    assert await titles(http, "/likes", other) == []
    await http.delete(f"{API}/likes/{first}", headers=listener)
    assert (await http.get(f"{API}/likes/ids", headers=listener)).json() == [second]


@pytest.mark.integration
async def test_playlist_songs_and_order(
    http: AsyncClient, live_app: FastAPI, listener: Headers, add_song: AddSong
) -> None:
    a, b, c = [await add_song(name) for name in "abc"]
    path = await new_playlist(http, listener, a, b, c, b)
    assert await titles(http, path, listener) == ["a", "b", "c"]

    async def order(*ids: str) -> int:
        body = {"song_ids": ids}
        return (await http.put(f"{API}{path}/order", json=body, headers=listener)).status_code

    assert await order(c, a, b) == 204
    assert await titles(http, path, listener) == ["c", "a", "b"]
    assert await order(c, a) == 409
    assert await order(c, a, a) == 409

    await http.delete(f"{API}{path}/songs/{a}", headers=listener)
    body = {"song_id": a, "position": 1}
    await http.post(f"{API}{path}/songs", json=body, headers=listener)
    assert await titles(http, path, listener) == ["c", "a", "b"]

    # A song that is hidden later disappears, does not get in the way, and comes back.
    async with live_app.state.sessions.begin() as session:
        (await session.get_one(Song, UUID(c))).publish_status = PublishStatus.hidden
    assert await titles(http, path, listener) == ["a", "b"]
    assert await order(b, a) == 204
    async with live_app.state.sessions.begin() as session:
        (await session.get_one(Song, UUID(c))).publish_status = PublishStatus.published
    assert await titles(http, path, listener) == ["b", "a", "c"]


@pytest.mark.integration
async def test_only_the_owner_changes_a_playlist(
    http: AsyncClient, live_app: FastAPI, listener: Headers, other: Headers, add_song: AddSong
) -> None:
    song = await add_song("Song")
    path = await new_playlist(http, listener, song)
    url = API + path
    assert (await http.get(url, headers=other)).status_code == 404
    await http.patch(url, json={"is_public": True, "description": "Mild"}, headers=listener)
    seen = (await http.get(url, headers=other)).json()
    assert (seen["is_mine"], seen["description"]) == (False, "Mild")

    async def refused(target: str) -> None:
        answers = [
            await http.patch(target, json={"title": "Mine now"}, headers=other),
            await http.post(f"{target}/songs", json={"song_id": song}, headers=other),
            await http.delete(f"{target}/songs/{song}", headers=other),
            await http.put(f"{target}/order", json={"song_ids": [song]}, headers=other),
            await http.delete(target, headers=other),
        ]
        assert [answer.status_code for answer in answers] == [404] * 5

    await refused(url)
    async with live_app.state.sessions.begin() as session:
        official = Playlist(title="Daily Mix", is_official=True, is_public=True)
        session.add(official)
    await refused(f"{API}/playlists/{official.id}")

    assert (await http.patch(url, json={"title": None}, headers=listener)).status_code == 422
    assert (await http.delete(url, headers=listener)).status_code == 204
    assert (await http.get(url, headers=listener)).status_code == 404


@pytest.mark.integration
async def test_playlist_limit(
    http: AsyncClient, listener: Headers, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert MAX_PLAYLISTS == 500
    monkeypatch.setattr("app.services.library.MAX_PLAYLISTS", 1)
    await new_playlist(http, listener)
    response = await http.post(f"{API}/playlists", json={"title": "Two"}, headers=listener)
    assert (response.status_code, response.json()["code"]) == (409, "limit_reached")


@pytest.mark.integration
async def test_library_and_pages(http: AsyncClient, listener: Headers, add_song: AddSong) -> None:
    song = await add_song("Song", lyrics="[00:01.50]One\n[00:01.00]Zero")
    hidden = await add_song("Hidden", publish_status=PublishStatus.hidden)
    await new_playlist(http, listener, song)
    await http.put(f"{API}/likes/{song}", headers=listener)
    items = (await http.get(f"{API}/library", headers=listener)).json()
    assert [(item["kind"], item["title"], item["song_count"]) for item in items] == [
        ("playlist", "Slow Sunday", 1),
        ("liked", "Liked Songs", 1),
        ("artist", "Nadia Vance", 1),
    ]
    assert await titles(http, f"/artists/{items[2]['id']}", listener) == ["Song"]
    for path in ("artists", "albums", "playlists"):
        assert (await http.get(f"{API}/{path}/{uuid4()}", headers=listener)).status_code == 404
    assert (await http.get(f"{API}/genres/none", headers=listener)).status_code == 404

    lyrics = (await http.get(f"{API}/songs/{song}/lyrics", headers=listener)).json()
    assert [line["text"] for line in lyrics] == ["Zero", "One"]
    assert (await http.get(f"{API}/songs/{hidden}/lyrics", headers=listener)).status_code == 404
    body = {"ids": [hidden, str(uuid4()), song]}
    found = (await http.post(f"{API}/songs/lookup", json=body, headers=listener)).json()
    assert [item["id"] for item in found] == [song]


@pytest.mark.integration
async def test_everything_needs_a_login(http: AsyncClient) -> None:
    some = uuid4()
    calls = [
        ("GET", "library"), ("GET", "likes"), ("GET", "likes/ids"), ("PUT", f"likes/{some}"),
        ("GET", "history"), ("GET", f"albums/{some}"), ("GET", f"artists/{some}"),
        ("GET", "genres/jazz"), ("POST", "playlists"), ("GET", f"playlists/{some}"),
        ("PATCH", f"playlists/{some}"), ("DELETE", f"playlists/{some}"), ("POST", "events"),
        ("POST", "songs/lookup"), ("GET", f"songs/{some}/lyrics"), ("PATCH", "me"),
    ]  # fmt: skip
    for method, path in calls:
        response = await http.request(method, f"{API}/{path}", json={})
        assert response.status_code == 401, path


@pytest.mark.integration
async def test_change_name(http: AsyncClient, listener: Headers) -> None:
    response = await http.patch(f"{API}/me", json={"display_name": " Mira "}, headers=listener)
    assert response.json()["display_name"] == "Mira"
    response = await http.patch(f"{API}/me", json={"display_name": " "}, headers=listener)
    assert response.status_code == 422


def play(song_id: str, seconds: float, **fields: Any) -> dict[str, Any]:
    started = datetime.now(UTC) - timedelta(minutes=5)
    return {
        "id": str(uuid4()),
        "song_id": song_id,
        "started_at": started.isoformat(),
        "played_ms": int(seconds * 1000),
    } | fields


@pytest.fixture
def send(http: AsyncClient, listener: Headers) -> Callable[..., Awaitable[None]]:
    async def run(*plays: dict[str, Any], headers: Headers = listener, **fields: Any) -> None:
        body = {"sent_at": datetime.now(UTC).isoformat(), "plays": plays} | fields
        response = await http.post(f"{API}/events", json=body, headers=headers)
        assert response.status_code == 204, response.text

    return run


@pytest.mark.integration
async def test_a_retry_never_counts_twice(
    http: AsyncClient, live_app: FastAPI, listener: Headers, other: Headers,
    add_song: AddSong, send: Callable[..., Awaitable[None]],
) -> None:  # fmt: skip
    song = await add_song("Song")
    event = play(song, 12)
    await send(event)
    assert await titles(http, "/history", listener) == []  # too short to count
    await send(event | {"played_ms": 31_000}, event)
    await send(event | {"played_ms": 40_000, "skipped": True})
    await send(event | {"played_ms": 5_000})  # arrives late
    # The same ID from somebody else changes nothing.
    await send(event | {"played_ms": 200_000, "completed": True}, headers=other)
    async with live_app.state.sessions() as session:
        row = (await session.scalars(select(PlayEvent))).one()
    assert (row.played_ms, row.counted, row.completed, row.skipped) == (40_000, True, False, True)
    assert await titles(http, "/history", listener) == ["Song"]


@pytest.mark.integration
async def test_events_are_checked(
    live_app: FastAPI, add_song: AddSong, send: Callable[..., Awaitable[None]]
) -> None:
    song = await add_song("Song")
    now = datetime.now(UTC)
    fast = timedelta(hours=3)  # a device whose clock is wrong
    await send(
        play(str(uuid4()), 60),  # a song that no longer exists
        play(song, 3600, started_at=(now + fast - timedelta(seconds=20)).isoformat()),
        sent_at=(now + fast).isoformat(),
    )
    async with live_app.state.sessions() as session:
        row = (await session.scalars(select(PlayEvent))).one()
    assert 20_000 <= row.played_ms <= 30_000  # not more than the time that passed
    assert abs(row.started_at - (now - timedelta(seconds=20))) < timedelta(seconds=5)


@pytest.mark.integration
async def test_time_in_the_app(
    live_app: FastAPI, add_song: AddSong, send: Callable[..., Awaitable[None]], other: Headers
) -> None:
    visit = {
        "id": str(uuid4()),
        "device_type": "web",
        "started_at": (datetime.now(UTC) - timedelta(minutes=10)).isoformat(),
    }
    listen = play(await add_song("Song"), 40, app_session_id=visit["id"])
    await send(listen, app_session=visit | {"active_ms": 30_000})
    for _ in range(2):
        await send(app_session=visit | {"active_ms": 60_000})
    await send(app_session=visit | {"active_ms": 30_000})
    await send(app_session=visit | {"active_ms": 90_000}, headers=other)
    async with live_app.state.sessions() as session:
        assert (await session.scalars(select(AppSession.active_ms))).all() == [60_000]
        linked = (await session.scalars(select(PlayEvent.app_session_id))).one()
    assert str(linked) == visit["id"]


@pytest.mark.parametrize(
    ("played", "duration", "counts"),
    [
        (29_999, 180_000, False), (30_000, 180_000, True), (19_999, 40_000, False),
        (20_000, 40_000, True), (30_000, 60_000, True), (30_000, None, True), (29_999, None, False),
    ],
)  # fmt: skip
def test_when_a_play_counts(played: int, duration: int | None, counts: bool) -> None:
    assert counts_as_play(played, duration) is counts


def test_lyrics() -> None:
    timed = parse_lyrics(
        "[ar:Mira]\n[offset:500]\n[00:10.5][01:00]Again\n[00:02.25] First\nno time"
    )
    assert [(line.time_ms, line.text) for line in timed] == [
        (1_750, "First"), (10_000, "Again"), (59_500, "Again"),
    ]  # fmt: skip
    plain = parse_lyrics("One\n\nTwo")
    assert [(line.time_ms, line.text) for line in plain] == [
        (None, "One"),
        (None, ""),
        (None, "Two"),
    ]
    assert parse_lyrics(None) == parse_lyrics("  ") == []
