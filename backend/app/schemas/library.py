from datetime import datetime
from enum import StrEnum
from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.schemas.songs import Artwork, SongOut

type Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
type Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1_000)]
MAX_SONGS = 1_000


class CollectionKind(StrEnum):
    playlist = "playlist"
    album = "album"
    artist = "artist"
    genre = "genre"
    liked = "liked"
    recent = "recent"


class CollectionOut(BaseModel):
    """Anything with a cover and a list of songs."""

    kind: CollectionKind
    # Null for liked songs and recently played, of which everybody has one
    id: UUID | None
    title: str
    # The artist of an album
    subtitle: str | None = None
    description: str | None = None
    artwork: Artwork | None
    # Only its owner can change a playlist
    is_mine: bool = False
    is_public: bool = False
    songs: list[SongOut]


class LibraryItem(BaseModel):
    """`id` is null for liked songs."""

    kind: CollectionKind
    id: UUID | None
    title: str
    # The artist of an album
    subtitle: str | None
    song_count: int
    artwork: Artwork | None
    added_at: datetime
    played_at: datetime | None


class PlaylistCreate(BaseModel):
    title: Title
    description: Description | None = None
    is_public: bool = False
    song_id: UUID | None = None


class PlaylistUpdate(BaseModel):
    """Only the fields that are sent are changed."""

    title: Title | None = None
    description: Description | None = None
    is_public: bool | None = None

    @model_validator(mode="after")
    def reject_nulls(self) -> Self:
        for name in ("title", "is_public"):
            if name in self.model_fields_set and getattr(self, name) is None:
                msg = f"{name} cannot be empty."
                raise ValueError(msg)
        return self


class PlaylistRef(BaseModel):
    id: UUID
    title: str


class PlaylistSongAdd(BaseModel):
    song_id: UUID
    # Counted from 0. Left out: at the end.
    position: Annotated[int, Field(ge=0, le=MAX_SONGS)] | None = None


class PlaylistOrder(BaseModel):
    """All songs that the playlist shows, in the new order."""

    song_ids: Annotated[list[UUID], Field(max_length=MAX_SONGS)]


class SongLookup(BaseModel):
    ids: Annotated[list[UUID], Field(max_length=500)]


class LyricLine(BaseModel):
    # Null when the lyrics have no times
    time_ms: int | None
    text: str
