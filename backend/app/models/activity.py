from datetime import datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, false
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedMixin, IdMixin, text_enum


class DeviceType(StrEnum):
    android = "android"
    ios = "ios"
    web = "web"


class AppSession(IdMixin, Base):
    """One visit to the app, for time-in-app statistics. Not a login session."""

    __tablename__ = "app_sessions"

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    device_type: Mapped[DeviceType] = mapped_column(text_enum(DeviceType, "device_type"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    # Time with the app open or music playing. The app sends the total, so a retry adds nothing.
    active_ms: Mapped[int] = mapped_column(default=0, server_default="0")

    __table_args__ = (
        CheckConstraint("active_ms >= 0", name="active_ms_positive"),
        Index("ix_app_sessions_user_started", "user_id", "started_at"),
        Index("ix_app_sessions_started", "started_at"),
    )


class PlayEvent(IdMixin, CreatedMixin, Base):
    __tablename__ = "play_events"

    # Created by the player. Sending a play again only updates it.
    client_event_id: Mapped[UUID] = mapped_column(unique=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    song_id: Mapped[UUID] = mapped_column(ForeignKey("songs.id", ondelete="CASCADE"))
    app_session_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("app_sessions.id", ondelete="SET NULL")
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    played_ms: Mapped[int]
    # Heard long enough to be a play. Decided here, never by the app.
    counted: Mapped[bool] = mapped_column(default=False, server_default=false())
    completed: Mapped[bool] = mapped_column(default=False)
    skipped: Mapped[bool] = mapped_column(default=False)
    source: Mapped[str | None] = mapped_column(String(40))

    __table_args__ = (
        CheckConstraint("played_ms >= 0", name="played_ms_positive"),
        Index("ix_play_events_user_started", "user_id", "started_at"),
        Index("ix_play_events_song_started", "song_id", "started_at"),
        Index("ix_play_events_started", "started_at"),
        Index("ix_play_events_app_session", "app_session_id"),
    )
