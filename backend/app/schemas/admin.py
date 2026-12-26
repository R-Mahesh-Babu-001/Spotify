"""Everything only the team sees, except songs."""

from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints, model_validator

from app.models import (
    Audience,
    DeviceType,
    RequestKind,
    RequestStatus,
    Role,
    SectionKind,
    UserStatus,
)
from app.schemas.auth import Email
from app.schemas.library import Description, Title
from app.schemas.songs import MAX_ARTWORK_BYTES, Artwork, ImageType, Name, SignedUpload, SongOut

type Change = Annotated[
    float | None, Field(description="Percent, against the period before. Null: nothing to compare")
]
type Headline = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
type Message = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1_000)
]


def _reject_nulls(model: BaseModel, *names: str) -> None:
    for name in names:
        if name in model.model_fields_set and getattr(model, name) is None:
            msg = f"{name} cannot be empty."
            raise ValueError(msg)


# Pictures


class ImageUpload(BaseModel):
    content_type: ImageType
    size_bytes: Annotated[int, Field(gt=0, le=MAX_ARTWORK_BYTES)]


class ImageUploadStarted(BaseModel):
    """PUT the file, then send `id` as `image_id` with whatever should show the picture."""

    id: UUID
    upload: SignedUpload
    expires_in: int


# Songs


class BulkAction(StrEnum):
    publish = "publish"
    hide = "hide"
    delete = "delete"


class BulkChange(BaseModel):
    song_ids: Annotated[list[UUID], Field(min_length=1, max_length=100)]
    action: BulkAction


class Changed(BaseModel):
    changed: int


class SongSort(StrEnum):
    most_played = "most_played"
    newest = "newest"
    by_title = "title"  # `title` is already a method of strings.


# Dashboard and analytics


class Period(StrEnum):
    """Whole days in the Asia/Kolkata time zone, today included."""

    today = "today"
    week = "7d"
    month = "30d"
    quarter = "90d"
    all = "all"


class Metric(BaseModel):
    value: int
    change: Change


class DayCount(BaseModel):
    day: date
    value: int


class SongCount(BaseModel):
    id: UUID
    title: str
    artist: str
    artwork: Artwork | None
    plays: int


class Dashboard(BaseModel):
    total_users: Metric
    active_users: Metric
    songs_played: Metric
    listening_ms: Metric
    average_ms: Metric
    signups: Metric
    # The last 7 days, or the last 30 when 30 days are chosen
    plays_per_day: list[DayCount]
    plays_change: Change
    top_songs: list[SongCount]


class ActivityItem(BaseModel):
    kind: Literal["played", "signed_up"]
    user_id: UUID
    user_name: str
    song_title: str | None
    at: datetime


class DeviceShare(BaseModel):
    device: DeviceType
    share: float


class GenreShare(BaseModel):
    name: str
    share: float


class ArtistCount(BaseModel):
    id: UUID
    name: str
    genre: str | None
    artwork: Artwork | None
    plays: int
    change: Change


class SkippedSong(BaseModel):
    id: UUID
    title: str
    artist: str
    skips: int
    # Percent of all starts
    rate: float


class SearchMissCount(BaseModel):
    term: str
    count: int


class Analytics(BaseModel):
    # Percent of active users who came on more than one day
    returning: float
    # In percentage points
    returning_change: float | None
    devices: list[DeviceShare]
    # Seven rows from Monday, 24 hours each
    plays_by_hour: list[list[int]]
    # The first of the three busiest hours in a row
    peak_hour: int | None
    top_genres: list[GenreShare]
    top_artists: list[ArtistCount]
    top_songs: list[SongCount]
    most_skipped: list[SkippedSong]
    search_misses: list[SearchMissCount]


# Users


class UserFilter(StrEnum):
    all = "all"
    active_today = "active_today"
    new = "new"
    inactive = "inactive"
    blocked = "blocked"


class UserState(StrEnum):
    """`new`: joined in the last 7 days. `inactive`: not seen for 30 days."""

    active = "active"
    new = "new"
    inactive = "inactive"
    blocked = "blocked"


class UserRow(BaseModel):
    id: UUID
    display_name: str
    email: str
    role: Role
    state: UserState
    created_at: datetime
    last_active_at: datetime | None
    songs_played: int
    listening_ms: int


class LoginDevice(BaseModel):
    """One login that still works."""

    name: str
    since: datetime
    last_used_at: datetime


class UserPlaylist(BaseModel):
    id: UUID
    title: str
    song_count: int
    is_public: bool


class UserDetails(UserRow):
    status: UserStatus
    app_ms: int
    average_session_ms: int
    ms_per_day: list[DayCount]
    devices: list[LoginDevice]
    top_songs: list[SongCount]
    playlists: list[UserPlaylist]


class UserPlay(BaseModel):
    id: UUID
    title: str
    artist: str
    artwork: Artwork | None
    started_at: datetime
    played_ms: int
    completed: bool
    skipped: bool


class UserVisit(BaseModel):
    id: UUID
    device: DeviceType
    started_at: datetime
    last_seen_at: datetime
    active_ms: int
    songs_played: int


class StatusUpdate(BaseModel):
    status: UserStatus


class MessageIn(BaseModel):
    title: Headline
    body: Message


# Team


class Invite(BaseModel):
    email: Email
    role: Literal[Role.viewer, Role.editor, Role.owner]


class TeamMember(BaseModel):
    id: UUID
    display_name: str
    email: str
    role: Role


class AuditOut(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    actor_name: str
    action: str
    target_type: str
    target_name: str | None
    details: dict[str, str | int | bool | list[str] | None] | None
    created_at: datetime


# Artists, albums and genres


class CatalogKind(StrEnum):
    artists = "artists"
    albums = "albums"
    genres = "genres"


class CatalogItem(BaseModel):
    id: UUID
    name: str
    # Albums only
    artist: str | None = None
    release_date: date | None = None
    # Artists only
    bio: str | None = None
    album_count: int | None = None
    song_count: int
    artwork: Artwork | None


class CatalogCreate(BaseModel):
    """`artist` is needed for albums, and used only there."""

    name: Name
    artist: Name | None = None
    release_date: date | None = None
    bio: Description | None = None
    image_id: UUID | None = None


class CatalogUpdate(BaseModel):
    """Only the fields that are sent are changed. `image_id: null` removes the picture."""

    name: Name | None = None
    artist: Name | None = None
    release_date: date | None = None
    bio: Description | None = None
    image_id: UUID | None = None

    @model_validator(mode="after")
    def reject_nulls(self) -> Self:
        _reject_nulls(self, "name", "artist")
        return self


class Merge(BaseModel):
    """Everything of `merge_ids` moves to `keep_id`. Then they are deleted."""

    keep_id: UUID
    merge_ids: Annotated[list[UUID], Field(min_length=1, max_length=50)]


# Official playlists


class OfficialPlaylist(BaseModel):
    id: UUID
    title: str
    description: str | None
    is_public: bool
    song_count: int
    artwork: Artwork | None
    updated_at: datetime


class OfficialPlaylistDetails(OfficialPlaylist):
    songs: list[SongOut]


class OfficialPlaylistSave(BaseModel):
    title: Title
    description: Description | None = None
    is_public: bool = False
    song_ids: Annotated[list[UUID], Field(max_length=1_000)] = []
    # Left out: the cover stays. Null: no cover.
    image_id: UUID | None = None


# Home


class ManagedSection(BaseModel):
    id: UUID
    kind: SectionKind
    title: str
    is_enabled: bool
    # Songs that come first
    pinned: list[SongOut]


class Banner(BaseModel):
    title: str
    image: str
    playlist_id: UUID | None


class HomeSetup(BaseModel):
    sections: list[ManagedSection]
    banner: Banner | None


class SectionOrder(BaseModel):
    section_ids: Annotated[list[UUID], Field(max_length=50)]


class SectionUpdate(BaseModel):
    title: Annotated[
        str | None, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
    ] = None
    is_enabled: bool | None = None
    pinned_ids: Annotated[list[UUID], Field(max_length=10)] | None = None


class BannerSave(BaseModel):
    title: Headline
    # Left out: the picture stays.
    image_id: UUID | None = None
    playlist_id: UUID | None = None


# Notifications


class BroadcastCreate(BaseModel):
    title: Headline
    body: Message
    audience: Audience = Audience.all
    image_id: UUID | None = None
    # Left out: now
    send_at: AwareDatetime | None = None


class BroadcastOut(BaseModel):
    id: UUID
    title: str
    body: str
    audience: Audience
    send_at: datetime
    delivered: bool
    recipients: int
    opened: int


class NotificationOut(BaseModel):
    id: UUID
    title: str
    body: str
    image: str | None
    created_at: datetime
    is_read: bool


class Unread(BaseModel):
    count: int


# Requests, reports and feedback


class RequestCreate(BaseModel):
    kind: RequestKind
    song_id: UUID | None = None
    song_title: Name | None = None
    artist_name: Name | None = None
    message: Message | None = None

    @model_validator(mode="after")
    def check_kind(self) -> Self:
        needed = {
            RequestKind.song: self.song_title,
            RequestKind.report: self.song_id,
            RequestKind.feedback: self.message,
        }[self.kind]
        if needed is None:
            msg = "Say which song it is about, or write a message."
            raise ValueError(msg)
        return self


class RequestOut(BaseModel):
    id: UUID
    kind: RequestKind
    status: RequestStatus
    user_name: str | None
    song_id: UUID | None
    song_title: str | None
    artist_name: str | None
    message: str | None
    created_at: datetime


class RequestUpdate(BaseModel):
    status: RequestStatus


class RequestCounts(BaseModel):
    new: int


class SearchMissIn(BaseModel):
    term: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


# Settings


class PublicConfig(BaseModel):
    """What the app needs before anybody logs in."""

    app_name: str
    logo: Artwork | None
    allow_signups: bool
    maintenance_mode: bool
    sends_email: bool
    """Without it, nobody can ask for a new password."""


class AppSettingsOut(PublicConfig):
    upload_max_mb: int


class AppSettingsUpdate(BaseModel):
    """Only the fields that are sent are changed. `logo_id: null` brings the first logo back."""

    app_name: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)] | None
    ) = None
    logo_id: UUID | None = None
    upload_max_mb: Literal[50, 100, 200, 500] | None = None
    allow_signups: bool | None = None
    maintenance_mode: bool | None = None

    @model_validator(mode="after")
    def reject_nulls(self) -> Self:
        _reject_nulls(self, "app_name", "upload_max_mb", "allow_signups", "maintenance_mode")
        return self
