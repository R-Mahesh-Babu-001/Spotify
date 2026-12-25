from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from app.core.config import Settings
from app.models import Role
from tests.conftest import LoginAs
from tests.demo import seed

pytestmark = pytest.mark.integration


def test_every_song_and_playlist_has_artwork() -> None:
    titles = {title for title, *_ in seed.SONGS}
    assert all(seed.artwork_file("song", title).exists() for title in titles)
    assert all(seed.artwork_file("playlist", title).exists() for title, _ in seed.PLAYLISTS)
    used = {song for _, songs in seed.PLAYLISTS for song in songs}
    assert used | set(seed.RECENT) | set(seed.TRENDING) <= titles


async def test_seeding_twice_changes_nothing(
    live_app: FastAPI, live_settings: Settings, http: AsyncClient, login_as: LoginAs,
    monkeypatch: pytest.MonkeyPatch,
) -> None:  # fmt: skip
    keep = {"Midnight Echoes", "Velvet Static", "Analog Dreams"}
    monkeypatch.setattr(seed, "_WAV_SECONDS", 4)
    monkeypatch.setattr(seed, "SONGS", [song for song in seed.SONGS if song[0] in keep])
    monkeypatch.setattr(seed, "PLAYLISTS", [("Daily Mix 01", ["Midnight Echoes", "Velvet Static"])])
    monkeypatch.setattr(seed, "TRENDING", ("Analog Dreams", "Midnight Echoes"))
    monkeypatch.setattr(seed, "RECENT", ("Midnight Echoes", "Velvet Static"))
    listener = await login_as(Role.user)

    async def home() -> list[dict[str, Any]]:
        sections: list[dict[str, Any]] = (await http.get("/api/v1/home", headers=listener)).json()
        return sections

    lines: list[str] = []
    seeder = seed.Seeder(
        live_app.state.sessions, live_app.state.storage, live_settings, lines.append
    )
    await seeder.run("user@example.com")
    first = await home()
    assert len(lines) == 3
    await seeder.run("user@example.com")
    assert len(lines) == 3  # every song was skipped
    assert await home() == first

    recent, made_for_you, trending, new = first
    assert [song["title"] for song in recent["songs"]] == ["Midnight Echoes", "Velvet Static"]
    assert made_for_you["playlists"][0]["subtitle"] == "Aria Chen, Sora & Mireille"
    assert trending["songs"][0]["title"] == "Analog Dreams"
    assert len(new["songs"]) == 3
    assert all(song["artwork"] for song in new["songs"])

    url = f"/api/v1/playlists/{made_for_you['playlists'][0]['id']}"
    playlist = (await http.get(url, headers=listener)).json()
    assert [song["title"] for song in playlist["songs"]] == ["Midnight Echoes", "Velvet Static"]
    missing = await http.get("/api/v1/playlists/" + new["id"], headers=listener)
    assert missing.status_code == 404
