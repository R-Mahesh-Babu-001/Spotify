from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Response
from sqlalchemy import select

from app.api.deps import AppSettings, CurrentUser, Cursor, Db, PageSize, Present, Storage
from app.core.pagination import Page
from app.models import Genre, Role
from app.schemas.songs import (
    GenreOut,
    HomeSectionOut,
    PlaylistOut,
    SearchResults,
    SongOut,
    StreamOut,
)
from app.services import songs as service
from app.services.home import HomeService
from app.services.search import search as run_search

router = APIRouter(tags=["songs"])


@router.get("/home", operation_id="getHome")
async def home(user: CurrentUser, session: Db, present: Present) -> list[HomeSectionOut]:
    return await HomeService(session, present).sections(user)


@router.get("/playlists/{playlist_id}", operation_id="getPlaylist")
async def get_playlist(
    _: CurrentUser, session: Db, present: Present, playlist_id: UUID
) -> PlaylistOut:
    return await HomeService(session, present).playlist(playlist_id)


@router.get("/songs", operation_id="listSongs")
async def list_songs(
    _: CurrentUser,
    session: Db,
    present: Present,
    genre: Annotated[str | None, Query(max_length=80)] = None,
    cursor: Cursor = None,
    limit: PageSize = 30,
) -> Page[SongOut]:
    """Songs that can be played now, newest first."""
    songs, following = await service.list_songs(session, genre=genre, cursor=cursor, limit=limit)
    return Page(items=[await present.song(song) for song in songs], next_cursor=following)


@router.get("/songs/{song_id}", operation_id="getSong")
async def get_song(_: CurrentUser, session: Db, present: Present, song_id: UUID) -> SongOut:
    return await present.song(await service.get_song(session, song_id))


@router.post("/songs/{song_id}/stream", operation_id="createStream")
async def create_stream(
    user: CurrentUser,
    session: Db,
    storage: Storage,
    settings: AppSettings,
    response: Response,
    song_id: UUID,
    quality: Annotated[Literal["normal", "high"], Query()] = "normal",
) -> StreamOut:
    """A short-lived link to the audio. Storage answers Range requests, so seeking works."""
    team = user.role.includes(Role.viewer)
    song = await service.get_song(session, song_id, include_hidden=team)
    if song.audio_key is None:
        raise service.NotFoundError("This song is not ready to play yet.")
    high = quality == "high" and song.audio_high_key is not None
    seconds = settings.stream_url_seconds
    key = song.audio_high_key if high and song.audio_high_key else song.audio_key
    response.headers["Cache-Control"] = "no-store"
    return StreamOut(
        url=await storage.signed_get(key, seconds),
        expires_at=datetime.now(UTC) + timedelta(seconds=seconds),
        bitrate_kbps=256 if high else 128,
    )


@router.get("/genres", operation_id="listGenres")
async def list_genres(_: CurrentUser, session: Db, present: Present) -> list[GenreOut]:
    genres = await session.scalars(select(Genre).order_by(Genre.name))
    return [await present.genre(genre) for genre in genres]


@router.get("/search", operation_id="search")
async def search(
    _: CurrentUser,
    session: Db,
    present: Present,
    q: Annotated[str, Query(min_length=1, max_length=100, pattern=r"\S")],
    limit: Annotated[int, Query(ge=1, le=20)] = 10,
) -> SearchResults:
    songs, artists, albums = await run_search(session, q, limit)
    return SearchResults(
        songs=[await present.song(song) for song in songs],
        artists=[await present.artist(artist) for artist in artists],
        albums=[await present.album(album) for album in albums],
    )
