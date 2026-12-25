"""Importing this package registers every table."""

from app.models.activity import AppSession, DeviceType, PlayEvent
from app.models.admin import (
    AppConfig,
    Audience,
    AuditEntry,
    Broadcast,
    HomePin,
    HomeSection,
    Image,
    ListenerRequest,
    Notification,
    RequestKind,
    RequestStatus,
    SearchMiss,
    SectionKind,
)
from app.models.catalog import Album, Artist, Genre, ProcessingStatus, PublishStatus, Song
from app.models.library import Like, Playlist, PlaylistSong
from app.models.system import RateLimit, StorageDeletion
from app.models.user import PasswordResetToken, Role, Session, User, UserStatus

__all__ = [
    "Album",
    "AppConfig",
    "AppSession",
    "Artist",
    "Audience",
    "AuditEntry",
    "Broadcast",
    "DeviceType",
    "Genre",
    "HomePin",
    "HomeSection",
    "Image",
    "Like",
    "ListenerRequest",
    "Notification",
    "PasswordResetToken",
    "PlayEvent",
    "Playlist",
    "PlaylistSong",
    "ProcessingStatus",
    "PublishStatus",
    "RateLimit",
    "RequestKind",
    "RequestStatus",
    "Role",
    "SearchMiss",
    "SectionKind",
    "Session",
    "Song",
    "StorageDeletion",
    "User",
    "UserStatus",
]
