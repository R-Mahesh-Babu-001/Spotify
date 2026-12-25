"""Importing this package registers every table."""

from app.models.activity import AppSession, DeviceType, PlayEvent
from app.models.admin import (
    AuditEntry,
    HomeSection,
    ListenerRequest,
    Notification,
    RequestKind,
    RequestStatus,
    SectionKind,
)
from app.models.catalog import Album, Artist, Genre, ProcessingStatus, PublishStatus, Song
from app.models.library import Like, Playlist, PlaylistSong
from app.models.system import RateLimit, StorageDeletion
from app.models.user import PasswordResetToken, Role, Session, User, UserStatus

__all__ = [
    "Album",
    "AppSession",
    "Artist",
    "AuditEntry",
    "DeviceType",
    "Genre",
    "HomeSection",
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
    "SectionKind",
    "Session",
    "Song",
    "StorageDeletion",
    "User",
    "UserStatus",
]
