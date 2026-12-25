"""Cursor pagination over time-ordered IDs, newest first."""

import base64
import binascii
from collections.abc import Sequence
from typing import Any
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import Select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.core.errors import AppError


class Page[T](BaseModel):
    items: list[T]
    # Send it back as `cursor` to get the next page. Null on the last page.
    next_cursor: str | None


class CountedPage[T](Page[T]):
    total: int


class InvalidCursorError(AppError):
    code = "invalid_cursor"


def encode_cursor(value: UUID) -> str:
    return base64.urlsafe_b64encode(value.bytes).decode().rstrip("=")


def decode_cursor(cursor: str) -> UUID:
    try:
        return UUID(bytes=base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
    except (ValueError, binascii.Error) as error:
        raise InvalidCursorError(
            "This page link is not valid. Start again from page one."
        ) from error


async def fetch_offset[M](
    session: AsyncSession, query: Select[tuple[M]], *, cursor: str | None, limit: int
) -> tuple[Sequence[M], str | None]:
    """For short admin lists in any order. The query must be ordered, with an ID at the end."""
    if cursor and not (cursor.isascii() and cursor.isdigit() and len(cursor) < 8):
        raise InvalidCursorError("This page link is not valid. Start again from page one.")
    start = int(cursor or 0)
    rows = (await session.scalars(query.offset(start).limit(limit + 1))).all()
    return rows[:limit], str(start + limit) if len(rows) > limit else None


async def fetch_page[M](
    session: AsyncSession,
    query: Select[tuple[M]],
    id_column: InstrumentedAttribute[UUID],
    *,
    cursor: str | None,
    limit: int,
) -> tuple[Sequence[M], str | None]:
    if cursor:
        query = query.where(id_column < decode_cursor(cursor))
    # One row more than asked for tells us whether another page exists.
    rows: Sequence[Any] = (
        await session.scalars(query.order_by(id_column.desc()).limit(limit + 1))
    ).all()
    items = rows[:limit]
    return items, encode_cursor(items[-1].id) if len(rows) > limit else None
