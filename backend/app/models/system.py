from datetime import datetime

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedMixin


class RateLimit(Base):
    """Counts attempts in a time window. Shared by all API processes."""

    __tablename__ = "rate_limits"

    key: Mapped[str] = mapped_column(String(128), primary_key=True)
    count: Mapped[int]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class StorageDeletion(CreatedMixin, Base):
    """Files to delete, written in the same transaction that stops using them."""

    __tablename__ = "storage_deletions"

    key: Mapped[str] = mapped_column(String(200), primary_key=True)
