from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedMixin, IdMixin, TimestampMixin


class Playlist(IdMixin, TimestampMixin, Base):
    __tablename__ = "playlists"

    owner_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    is_public: Mapped[bool] = mapped_column(default=False)
    is_official: Mapped[bool] = mapped_column(default=False)
    artwork_key: Mapped[str | None] = mapped_column(String(200))

    __table_args__ = (
        CheckConstraint("is_official OR owner_id IS NOT NULL", name="official_or_owned"),
    )


class PlaylistSong(CreatedMixin, Base):
    __tablename__ = "playlist_songs"

    playlist_id: Mapped[UUID] = mapped_column(
        ForeignKey("playlists.id", ondelete="CASCADE"), primary_key=True
    )
    song_id: Mapped[UUID] = mapped_column(
        ForeignKey("songs.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    position: Mapped[int]

    __table_args__ = (
        # Checked at commit, so songs can swap places within one transaction.
        UniqueConstraint(
            "playlist_id",
            "position",
            name="uq_playlist_songs_position",
            deferrable=True,
            initially="DEFERRED",
        ),
    )


class Like(CreatedMixin, Base):
    __tablename__ = "likes"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    song_id: Mapped[UUID] = mapped_column(
        ForeignKey("songs.id", ondelete="CASCADE"), primary_key=True, index=True
    )

    __table_args__ = (Index("ix_likes_user_created", "user_id", "created_at"),)
