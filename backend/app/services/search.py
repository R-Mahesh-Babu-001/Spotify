"""Search as you type: word prefixes through full-text search, typos through trigrams."""

from collections.abc import Sequence
from typing import Any

from sqlalchemy import ColumnElement, Text, bindparam, case, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, joinedload

from app.models import Album, Artist, Song
from app.services.songs import WITH_DETAILS, is_listenable

_SIMILARITY = 0.45


def prefix_query(words: str) -> str:
    """Every word must appear, as a whole or as a beginning. Quoting makes any input safe."""
    quoted = (word.replace("\\", " ").replace("'", " ").strip() for word in words.split())
    return " & ".join(f"'{word}':*" for word in quoted if word)


def _match(
    words: str, column: InstrumentedAttribute[str], vector: InstrumentedAttribute[str]
) -> tuple[ColumnElement[bool], ColumnElement[Any]]:
    tsquery = func.to_tsquery("simple", prefix_query(words))
    term = bindparam(None, words, type_=Text)
    exact: ColumnElement[bool] = vector.op("@@", is_comparison=True)(tsquery)
    # "%>" can use the trigram index, unlike comparing word_similarity() with a number.
    similar: ColumnElement[bool] = column.op("%>", is_comparison=True)(term)
    score = case((exact, 1.0), else_=0.0) + func.word_similarity(term, column)
    return or_(exact, similar), score


async def search(
    session: AsyncSession, words: str, limit: int
) -> tuple[Sequence[Song], Sequence[Artist], Sequence[Album]]:
    words = " ".join(words.split())
    # Only for this transaction, because pooled connections are shared.
    await session.execute(
        text("SELECT set_config('pg_trgm.word_similarity_threshold', :value, true)"),
        {"value": str(_SIMILARITY)},
    )

    found, score = _match(words, Song.search_text, Song.search_vector)
    title_score = func.word_similarity(bindparam(None, words, type_=Text), Song.title)
    songs = await session.scalars(
        select(Song)
        .options(*WITH_DETAILS)
        .where(is_listenable(), found)
        .order_by((score + title_score).desc(), Song.id.desc())
        .limit(limit)
    )

    # Artists and albums without a song to play would lead to an empty page.
    found, score = _match(words, Artist.name, Artist.search_vector)
    artists = await session.scalars(
        select(Artist)
        .where(found, select(Song.id).where(Song.artist_id == Artist.id, is_listenable()).exists())
        .order_by(score.desc(), Artist.name)
        .limit(limit)
    )

    found, score = _match(words, Album.title, Album.search_vector)
    albums = await session.scalars(
        select(Album)
        .options(joinedload(Album.artist))
        .where(found, select(Song.id).where(Song.album_id == Album.id, is_listenable()).exists())
        .order_by(score.desc(), Album.title)
        .limit(limit)
    )
    return songs.all(), artists.all(), albums.all()
