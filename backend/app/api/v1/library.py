from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Path, status

from app.api.deps import CurrentUser, Db, Present
from app.schemas.events import EventsIn
from app.schemas.library import (
    CollectionOut,
    LibraryItem,
    LyricLine,
    PlaylistCreate,
    PlaylistOrder,
    PlaylistRef,
    PlaylistSongAdd,
    PlaylistUpdate,
    SongLookup,
)
from app.schemas.songs import SongOut
from app.services import events as events_service
from app.services.library import LibraryService
from app.services.lyrics import parse_lyrics
from app.services.songs import get_song

router = APIRouter(tags=["library"])


def _library(session: Db, present: Present, user: CurrentUser) -> LibraryService:
    return LibraryService(session, present, user)


type Library = Annotated[LibraryService, Depends(_library)]
NO_CONTENT = status.HTTP_204_NO_CONTENT


@router.get("/library", operation_id="getLibrary")
async def get_library(library: Library) -> list[LibraryItem]:
    return await library.items()


@router.get("/likes", operation_id="getLikedSongs")
async def get_liked_songs(library: Library) -> CollectionOut:
    return await library.liked_songs()


@router.get("/likes/ids", operation_id="getLikedIds")
async def get_liked_ids(library: Library) -> list[UUID]:
    return list(await library.liked_ids())


@router.put("/likes/{song_id}", operation_id="likeSong", status_code=NO_CONTENT)
async def like_song(library: Library, song_id: UUID) -> None:
    await library.like(song_id)


@router.delete("/likes/{song_id}", operation_id="unlikeSong", status_code=NO_CONTENT)
async def unlike_song(library: Library, song_id: UUID) -> None:
    await library.unlike(song_id)


@router.get("/history", operation_id="getRecentlyPlayed")
async def get_recently_played(library: Library) -> CollectionOut:
    return await library.recently_played()


@router.get("/albums/{album_id}", operation_id="getAlbum")
async def get_album(library: Library, album_id: UUID) -> CollectionOut:
    return await library.album(album_id)


@router.get("/artists/{artist_id}", operation_id="getArtist")
async def get_artist(library: Library, artist_id: UUID) -> CollectionOut:
    return await library.artist(artist_id)


@router.get("/genres/{slug}", operation_id="getGenre")
async def get_genre(library: Library, slug: Annotated[str, Path(max_length=80)]) -> CollectionOut:
    return await library.genre(slug)


@router.post("/playlists", operation_id="createPlaylist", status_code=status.HTTP_201_CREATED)
async def create_playlist(library: Library, body: PlaylistCreate) -> PlaylistRef:
    return await library.create_playlist(body)


@router.get("/playlists/{playlist_id}", operation_id="getPlaylist")
async def get_playlist(library: Library, playlist_id: UUID) -> CollectionOut:
    return await library.playlist(playlist_id)


@router.patch("/playlists/{playlist_id}", operation_id="updatePlaylist", status_code=NO_CONTENT)
async def update_playlist(library: Library, playlist_id: UUID, body: PlaylistUpdate) -> None:
    await library.update_playlist(playlist_id, body)


@router.delete("/playlists/{playlist_id}", operation_id="deletePlaylist", status_code=NO_CONTENT)
async def delete_playlist(library: Library, playlist_id: UUID) -> None:
    await library.delete_playlist(playlist_id)


@router.post(
    "/playlists/{playlist_id}/songs", operation_id="addPlaylistSong", status_code=NO_CONTENT
)
async def add_playlist_song(library: Library, playlist_id: UUID, body: PlaylistSongAdd) -> None:
    await library.add_song(playlist_id, body.song_id, body.position)


@router.delete(
    "/playlists/{playlist_id}/songs/{song_id}",
    operation_id="removePlaylistSong",
    status_code=NO_CONTENT,
)
async def remove_playlist_song(library: Library, playlist_id: UUID, song_id: UUID) -> None:
    await library.remove_song(playlist_id, song_id)


@router.put(
    "/playlists/{playlist_id}/order", operation_id="reorderPlaylist", status_code=NO_CONTENT
)
async def reorder_playlist(library: Library, playlist_id: UUID, body: PlaylistOrder) -> None:
    await library.reorder(playlist_id, body.song_ids)


@router.post("/songs/lookup", operation_id="lookupSongs")
async def lookup_songs(library: Library, body: SongLookup) -> list[SongOut]:
    """Fresh details for a saved queue. Songs that are gone are left out."""
    return await library.lookup(body.ids)


@router.get("/songs/{song_id}/lyrics", operation_id="getLyrics")
async def get_lyrics(_: CurrentUser, session: Db, song_id: UUID) -> list[LyricLine]:
    """Empty when the song has no lyrics."""
    return parse_lyrics((await get_song(session, song_id)).lyrics)


@router.post("/events", operation_id="recordEvents", status_code=NO_CONTENT)
async def record_events(user: CurrentUser, session: Db, body: EventsIn) -> None:
    """Listening and time in the app. Sending the same events again never counts them twice."""
    await events_service.record(session, user, body)
