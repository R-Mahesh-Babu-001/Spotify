from datetime import date, datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints, model_validator

from app.models import ProcessingStatus, PublishStatus, SectionKind

type Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
type Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
type AudioType = Literal[
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/vnd.wave",
    "audio/flac",
    "audio/x-flac",
    "audio/mp4",
    "audio/x-m4a",
    "audio/m4a",
]
type ImageType = Literal["image/jpeg", "image/png", "image/webp"]
MAX_ARTWORK_BYTES = 15_000_000


class Artwork(BaseModel):
    """Signed links to square WebP images: 128, 320 and 640 pixels."""

    small: str
    medium: str
    large: str


class NamedItem(BaseModel):
    id: UUID
    name: str


class GenreOut(NamedItem):
    slug: str
    artwork: Artwork | None


class ArtistOut(NamedItem):
    artwork: Artwork | None


class AlbumOut(BaseModel):
    id: UUID
    title: str
    artist: NamedItem
    release_date: date | None
    artwork: Artwork | None


class SongOut(BaseModel):
    id: UUID
    title: str
    artist: NamedItem
    album: NamedItem | None
    genre: NamedItem | None
    featured_artists: str | None
    duration_ms: int | None
    release_date: date | None
    explicit: bool
    allow_download: bool
    artwork: Artwork | None


class AdminSongOut(SongOut):
    plays: int
    feature_on_home: bool
    # Audio exists. Stays true while a replacement is on its way.
    is_playable: bool
    publish_status: PublishStatus
    publish_at: datetime | None
    processing_status: ProcessingStatus
    failure_code: str | None
    failure_detail: str | None
    can_retry: bool
    source_filename: str | None
    stored_bytes: int
    language: str | None
    moods: list[str]
    lyrics: str | None
    credits: str | None
    created_at: datetime
    updated_at: datetime


class _Schedule(BaseModel):
    publish_status: PublishStatus | None = None
    publish_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def check_schedule(self) -> Self:
        if (self.publish_status is PublishStatus.scheduled) != (self.publish_at is not None):
            msg = "Scheduled songs need publish_at, and only they can have it."
            raise ValueError(msg)
        return self


class ArtworkUpload(BaseModel):
    content_type: ImageType
    size_bytes: Annotated[int, Field(gt=0, le=MAX_ARTWORK_BYTES)]


class AudioUpload(BaseModel):
    file_name: Annotated[str, Field(min_length=1, max_length=255)]
    content_type: AudioType
    size_bytes: Annotated[int, Field(gt=0)]


class SongUpload(AudioUpload, _Schedule):
    artwork: ArtworkUpload | None = None

    title: Name
    artist: Name
    album: Name | None = None
    genre: Annotated[str, Field(description="Genre slug", max_length=80)] | None = None
    featured_artists: Annotated[str, Field(max_length=300)] | None = None
    language: Tag | None = None
    moods: Annotated[list[Tag], Field(max_length=10)] = []
    release_date: date | None = None
    lyrics: Annotated[str, Field(max_length=50_000)] | None = None
    credits: Annotated[str, Field(max_length=5_000)] | None = None
    explicit: bool = False
    allow_download: bool = True
    feature_on_home: bool = False


class SongUpdate(_Schedule):
    """Only the fields that are sent are changed."""

    title: Name | None = None
    artist: Name | None = None
    album: Name | None = None
    genre: Annotated[str, Field(description="Genre slug", max_length=80)] | None = None
    featured_artists: Annotated[str, Field(max_length=300)] | None = None
    language: Tag | None = None
    moods: Annotated[list[Tag], Field(max_length=10)] | None = None
    release_date: date | None = None
    lyrics: Annotated[str, Field(max_length=50_000)] | None = None
    credits: Annotated[str, Field(max_length=5_000)] | None = None
    explicit: bool | None = None
    allow_download: bool | None = None
    feature_on_home: bool | None = None
    # A picture from POST /admin/images. Null: use the cover of the album.
    image_id: UUID | None = None

    @model_validator(mode="after")
    def reject_nulls(self) -> Self:
        required = (
            *("title", "artist", "moods", "explicit"),
            *("allow_download", "publish_status", "feature_on_home"),
        )
        for name in required:
            if name in self.model_fields_set and getattr(self, name) is None:
                msg = f"{name} cannot be empty."
                raise ValueError(msg)
        return self


class SignedUpload(BaseModel):
    """Send the file with PUT to `url`, with exactly these headers."""

    url: str
    headers: dict[str, str]


class SongUploadStarted(BaseModel):
    song: AdminSongOut
    audio: SignedUpload
    artwork: SignedUpload | None
    expires_in: int


class StreamOut(BaseModel):
    """Put `url` in an <audio> element. Ask for a new one when it expires."""

    url: str
    expires_at: datetime
    bitrate_kbps: Literal[128, 256]


class DownloadOut(StreamOut):
    """To keep on the device. `size_bytes` tells whether there is room for it."""

    size_bytes: int


class SearchResults(BaseModel):
    songs: list[SongOut]
    artists: list[ArtistOut]
    albums: list[AlbumOut]


class StorageReport(BaseModel):
    used_bytes: int
    limit_bytes: int
    # True from 80% of the limit.
    warning: bool
    # True when new uploads are refused.
    full: bool
    # For one audio file
    upload_max_mb: int


class PlaylistCard(BaseModel):
    id: UUID
    title: str
    # A few artists on the playlist
    subtitle: str
    artwork: Artwork | None


class HomeSectionOut(BaseModel):
    """`playlists` is filled for made_for_you, `songs` for every other kind."""

    id: UUID
    kind: SectionKind
    title: str
    songs: list[SongOut] = []
    playlists: list[PlaylistCard] = []
