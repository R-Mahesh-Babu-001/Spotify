from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Computed,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, IdMixin, TimestampMixin, text_enum


class ProcessingStatus(StrEnum):
    awaiting_upload = "awaiting_upload"
    queued = "queued"
    processing = "processing"
    ready = "ready"
    failed = "failed"


class PublishStatus(StrEnum):
    draft = "draft"
    scheduled = "scheduled"
    published = "published"
    hidden = "hidden"


def search_vector(column: str) -> Computed:
    # "simple" does not assume a language, so it works for every script.
    return Computed(f"to_tsvector('simple', {column})", persisted=True)


class Artist(IdMixin, TimestampMixin, Base):
    __tablename__ = "artists"

    name: Mapped[str] = mapped_column(String(200))
    bio: Mapped[str | None] = mapped_column(Text)
    artwork_key: Mapped[str | None] = mapped_column(String(200))
    search_vector: Mapped[str] = mapped_column(TSVECTOR, search_vector("name"), deferred=True)

    __table_args__ = (
        Index("uq_artists_name_lower", func.lower(name), unique=True),
        Index("ix_artists_search_vector", "search_vector", postgresql_using="gin"),
        Index(
            "ix_artists_name_trgm",
            "name",
            postgresql_using="gin",
            postgresql_ops={"name": "gin_trgm_ops"},
        ),
    )


class Album(IdMixin, TimestampMixin, Base):
    __tablename__ = "albums"

    title: Mapped[str] = mapped_column(String(200))
    artist_id: Mapped[UUID] = mapped_column(ForeignKey("artists.id", ondelete="RESTRICT"))
    release_date: Mapped[date | None]
    artwork_key: Mapped[str | None] = mapped_column(String(200))
    search_vector: Mapped[str] = mapped_column(TSVECTOR, search_vector("title"), deferred=True)

    artist: Mapped[Artist] = relationship(lazy="raise")

    __table_args__ = (
        Index("uq_albums_artist_title_lower", "artist_id", func.lower(title), unique=True),
        Index("ix_albums_search_vector", "search_vector", postgresql_using="gin"),
        Index(
            "ix_albums_title_trgm",
            "title",
            postgresql_using="gin",
            postgresql_ops={"title": "gin_trgm_ops"},
        ),
    )


class Genre(IdMixin, TimestampMixin, Base):
    __tablename__ = "genres"

    name: Mapped[str] = mapped_column(String(80), unique=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    artwork_key: Mapped[str | None] = mapped_column(String(200))


class Song(IdMixin, TimestampMixin, Base):
    """Metadata and object keys only. The files themselves are in object storage."""

    __tablename__ = "songs"

    title: Mapped[str] = mapped_column(String(200))
    artist_id: Mapped[UUID] = mapped_column(
        ForeignKey("artists.id", ondelete="RESTRICT"), index=True
    )
    album_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("albums.id", ondelete="SET NULL"), index=True
    )
    genre_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("genres.id", ondelete="SET NULL"), index=True
    )
    uploaded_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    track_number: Mapped[int | None]
    featured_artists: Mapped[str | None] = mapped_column(String(300))
    language: Mapped[str | None] = mapped_column(String(40))
    moods: Mapped[list[str]] = mapped_column(
        ARRAY(String(40)), default=list, server_default=text("'{}'")
    )
    release_date: Mapped[date | None]
    lyrics: Mapped[str | None] = mapped_column(Text)
    credits: Mapped[str | None] = mapped_column(Text)
    explicit: Mapped[bool] = mapped_column(default=False)
    allow_download: Mapped[bool] = mapped_column(default=True)

    publish_status: Mapped[PublishStatus] = mapped_column(
        text_enum(PublishStatus, "publish_status"), default=PublishStatus.draft
    )
    publish_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    processing_status: Mapped[ProcessingStatus] = mapped_column(
        text_enum(ProcessingStatus, "processing_status"), default=ProcessingStatus.awaiting_upload
    )
    processing_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(default=0)
    failure_code: Mapped[str | None] = mapped_column(String(40))
    failure_detail: Mapped[str | None] = mapped_column(String(300))

    source_key: Mapped[str | None] = mapped_column(String(200))
    source_filename: Mapped[str | None] = mapped_column(String(255))
    source_bytes: Mapped[int | None] = mapped_column(BigInteger)
    source_sha256: Mapped[str | None] = mapped_column(String(64), unique=True)
    artwork_source_key: Mapped[str | None] = mapped_column(String(200))

    audio_key: Mapped[str | None] = mapped_column(String(200))
    audio_high_key: Mapped[str | None] = mapped_column(String(200))
    artwork_key: Mapped[str | None] = mapped_column(String(200))
    duration_ms: Mapped[int | None]
    stored_bytes: Mapped[int] = mapped_column(BigInteger, default=0)

    # Title, artist and album together, written by the songs service.
    search_text: Mapped[str] = mapped_column(Text, deferred=True)
    search_vector: Mapped[str] = mapped_column(
        TSVECTOR, search_vector("search_text"), deferred=True
    )

    artist: Mapped[Artist] = relationship(lazy="raise")
    album: Mapped[Album | None] = relationship(lazy="raise")
    genre: Mapped[Genre | None] = relationship(lazy="raise")

    __table_args__ = (
        Index("ix_songs_search_vector", "search_vector", postgresql_using="gin"),
        Index(
            "ix_songs_search_text_trgm",
            "search_text",
            postgresql_using="gin",
            postgresql_ops={"search_text": "gin_trgm_ops"},
        ),
        Index("ix_songs_status", "processing_status", "publish_status"),
    )
