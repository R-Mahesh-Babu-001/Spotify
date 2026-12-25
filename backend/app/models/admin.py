from datetime import date, datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import BigInteger, CheckConstraint, Date, DateTime, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.config import APP_NAME
from app.db.base import Base, CreatedMixin, IdMixin, TimestampMixin, text_enum


class SectionKind(StrEnum):
    recently_played = "recently_played"
    made_for_you = "made_for_you"
    trending = "trending"
    new_releases = "new_releases"
    playlist = "playlist"


class HomeSection(IdMixin, TimestampMixin, Base):
    __tablename__ = "home_sections"

    kind: Mapped[SectionKind] = mapped_column(text_enum(SectionKind, "kind"))
    title: Mapped[str] = mapped_column(String(80))
    position: Mapped[int]
    is_enabled: Mapped[bool] = mapped_column(default=True)
    playlist_id: Mapped[UUID | None] = mapped_column(ForeignKey("playlists.id", ondelete="CASCADE"))


class HomePin(Base):
    """A song the team put first in a section."""

    __tablename__ = "home_pins"

    section_id: Mapped[UUID] = mapped_column(
        ForeignKey("home_sections.id", ondelete="CASCADE"), primary_key=True
    )
    song_id: Mapped[UUID] = mapped_column(
        ForeignKey("songs.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    position: Mapped[int]


class Audience(StrEnum):
    all = "all"
    active = "active"
    inactive = "inactive"


class Broadcast(IdMixin, CreatedMixin, Base):
    """One message to many people. When `send_at` has passed, each of them gets a notification."""

    __tablename__ = "broadcasts"

    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    image_key: Mapped[str | None] = mapped_column(String(200))
    audience: Mapped[Audience] = mapped_column(text_enum(Audience, "audience"))
    send_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class Notification(IdMixin, CreatedMixin, Base):
    """One message for one person."""

    __tablename__ = "notifications"

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    link: Mapped[str | None] = mapped_column(String(300))
    broadcast_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("broadcasts.id", ondelete="CASCADE"), index=True
    )
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    __table_args__ = (Index("ix_notifications_user_created", "user_id", "created_at"),)


class RequestKind(StrEnum):
    song = "song"
    report = "report"
    feedback = "feedback"


class RequestStatus(StrEnum):
    new = "new"
    in_progress = "in_progress"
    resolved = "resolved"


class ListenerRequest(IdMixin, TimestampMixin, Base):
    """A song request, a reported song, or feedback."""

    __tablename__ = "requests"

    kind: Mapped[RequestKind] = mapped_column(text_enum(RequestKind, "kind"))
    status: Mapped[RequestStatus] = mapped_column(
        text_enum(RequestStatus, "status"), default=RequestStatus.new
    )
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    song_id: Mapped[UUID | None] = mapped_column(ForeignKey("songs.id", ondelete="CASCADE"))
    song_title: Mapped[str | None] = mapped_column(String(200))
    artist_name: Mapped[str | None] = mapped_column(String(200))
    message: Mapped[str | None] = mapped_column(Text)
    handled_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    __table_args__ = (Index("ix_requests_kind_status", "kind", "status"),)


class AuditEntry(IdMixin, CreatedMixin, Base):
    __tablename__ = "admin_audit_log"

    actor_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    # Kept as text, so the log still makes sense after an account is deleted.
    actor_name: Mapped[str] = mapped_column(String(80))
    action: Mapped[str] = mapped_column(String(60))
    target_type: Mapped[str] = mapped_column(String(40))
    target_id: Mapped[UUID | None]
    target_name: Mapped[str | None] = mapped_column(String(200))
    details: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    request_id: Mapped[str | None] = mapped_column(String(64))

    __table_args__ = (Index("ix_admin_audit_log_created", "created_at"),)


class Image(IdMixin, CreatedMixin, Base):
    """A picture uploaded in the admin. Its files are under `covers/{id}/`."""

    __tablename__ = "images"

    content_type: Mapped[str] = mapped_column(String(40))
    source_bytes: Mapped[int] = mapped_column(BigInteger)
    # Null until something uses the picture. An upload that nothing uses is removed after a day.
    stored_bytes: Mapped[int | None] = mapped_column(BigInteger)


class SearchMiss(Base):
    """How often a search found nothing. It does not say who searched."""

    __tablename__ = "search_misses"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    term: Mapped[str] = mapped_column(String(100), primary_key=True)
    count: Mapped[int]


class AppConfig(Base):
    """What an owner can change without a deployment. One row, or none for the defaults."""

    __tablename__ = "app_config"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    app_name: Mapped[str] = mapped_column(String(40), default=APP_NAME)
    logo_key: Mapped[str | None] = mapped_column(String(200))
    # Null: UPLOAD_MAX_MB
    upload_max_mb: Mapped[int | None]
    allow_signups: Mapped[bool] = mapped_column(default=True)
    maintenance_mode: Mapped[bool] = mapped_column(default=False)
    banner_title: Mapped[str | None] = mapped_column(String(120))
    banner_image_key: Mapped[str | None] = mapped_column(String(200))
    banner_playlist_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("playlists.id", ondelete="SET NULL")
    )

    __table_args__ = (CheckConstraint("id = 1", name="one_row"),)
