"""Artists, albums and genres in the admin."""

import re
import unicodedata
from uuid import UUID, uuid7

from sqlalchemy import ColumnElement, Select, delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, joinedload

from app.core.errors import AppError, ConflictError, NotFoundError
from app.core.pagination import fetch_offset
from app.models import Album, Artist, Genre, Song, User
from app.schemas.admin import CatalogCreate, CatalogItem, CatalogKind, CatalogUpdate, Merge
from app.services import audit
from app.services.images import ImageService
from app.services.presenter import Presenter
from app.services.songs import find_or_create_artist, refresh_search_text

type Entry = Artist | Album | Genre
_MODELS: dict[CatalogKind, type[Entry]] = {
    CatalogKind.artists: Artist,
    CatalogKind.albums: Album,
    CatalogKind.genres: Genre,
}
_SONG_COLUMN = {
    CatalogKind.artists: Song.artist_id,
    CatalogKind.albums: Song.album_id,
    CatalogKind.genres: Song.genre_id,
}
_NAME = {
    CatalogKind.artists: Artist.name,
    CatalogKind.albums: Album.title,
    CatalogKind.genres: Genre.name,
}
_SIMILAR = 0.5
_MAX_SUGGESTIONS = 20


class NameTakenError(ConflictError):
    code = "name_taken"


class InUseError(ConflictError):
    code = "in_use"


class ArtistNeededError(AppError):
    code = "artist_needed"


def slugify(name: str) -> str:
    """Letters of every script stay, so a genre with a Tamil name gets a readable address."""
    plain = unicodedata.normalize("NFKC", name).lower()
    # Vowel signs of Indian scripts are marks, which \w leaves out.
    kept = "".join(c if c.isalnum() or unicodedata.category(c)[0] == "M" else "-" for c in plain)
    return re.sub(r"-+", "-", kept).strip("-")[:80] or str(uuid7())


class CatalogService:
    def __init__(
        self, session: AsyncSession, present: Presenter, images: ImageService, kind: CatalogKind
    ) -> None:
        self._session = session
        self._present = present
        self._images = images
        self._kind = kind
        self._model = _MODELS[kind]

    async def items(
        self, search: str | None, cursor: str | None, limit: int
    ) -> tuple[list[CatalogItem], str | None, int]:
        name = _NAME[self._kind]
        query = self._query()
        total = select(func.count()).select_from(self._model)
        if search and search.strip():
            matches: ColumnElement[bool] = name.icontains(search.strip(), autoescape=True)
            if self._kind is CatalogKind.albums:
                named = select(Artist.id).where(
                    Artist.name.icontains(search.strip(), autoescape=True)
                )
                matches = or_(matches, Album.artist_id.in_(named))
            query, total = query.where(matches), total.where(matches)
        rows, following = await fetch_offset(
            self._session,
            query.order_by(func.lower(name), self._model.id),
            cursor=cursor,
            limit=limit,
        )
        return await self._items(list(rows)), following, await self._session.scalar(total) or 0

    async def create(self, actor: User, body: CatalogCreate) -> CatalogItem:
        entry: Entry
        if self._kind is CatalogKind.artists:
            entry = Artist(name=body.name, bio=body.bio or None)
        elif self._kind is CatalogKind.genres:
            entry = Genre(name=body.name[:80], slug=slugify(body.name))
        elif body.artist is None:
            raise ArtistNeededError("Choose the artist of this album.")
        else:
            artist = await find_or_create_artist(self._session, body.artist)
            entry = Album(title=body.name, artist_id=artist.id, release_date=body.release_date)
        entry.artwork_key = await self._images.replace(None, body.image_id)
        self._session.add(entry)
        return await self._save(actor, entry, "created")

    async def update(self, actor: User, entry_id: UUID, body: CatalogUpdate) -> CatalogItem:
        entry = await self._get(entry_id)
        sent = body.model_dump(exclude_unset=True)
        # First: this also saves what has changed so far, and only both changes together may be allowed.
        artist = (
            await find_or_create_artist(self._session, sent["artist"])
            if isinstance(entry, Album) and "artist" in sent
            else None
        )
        if "image_id" in sent:
            entry.artwork_key = await self._images.replace(entry.artwork_key, sent["image_id"])
        if "name" in sent:
            if isinstance(entry, Album):
                entry.title = sent["name"]
            elif isinstance(entry, Genre):
                # The address stays, so links to it keep working.
                entry.name = sent["name"][:80]
            else:
                entry.name = sent["name"]
        if isinstance(entry, Artist) and "bio" in sent:
            entry.bio = sent["bio"] or None
        if isinstance(entry, Album):
            if "release_date" in sent:
                entry.release_date = sent["release_date"]
            if artist:
                entry.artist_id = artist.id
                await self._check_name()
                # The songs of an album have its artist.
                await self._session.execute(
                    update(Song).where(Song.album_id == entry.id).values(artist_id=artist.id)
                )
        return await self._save(actor, entry, "updated", fields=sorted(sent))

    async def delete(self, actor: User, entry_id: UUID) -> None:
        entry = await self._get(entry_id)
        if isinstance(entry, Artist):
            songs = await self._session.scalar(
                select(func.count()).select_from(Song).where(Song.artist_id == entry.id)
            )
            if songs:
                noun = "song" if songs == 1 else "songs"
                raise InUseError(
                    f"This artist still has {songs} {noun}. Delete or move them first."
                )
            albums = await self._session.scalars(
                delete(Album).where(Album.artist_id == entry.id).returning(Album.artwork_key)
            )
            for artwork_key in albums.all():
                await self._images.drop(artwork_key)
        touched = await self._song_ids([entry.id])
        self._record(actor, entry, "deleted")
        await self._images.drop(entry.artwork_key)
        await self._session.delete(entry)
        await self._session.flush()
        await refresh_search_text(self._session, touched)
        await self._session.commit()

    async def duplicates(self) -> list[list[CatalogItem]]:
        """Pairs with nearly the same name. A person decides; nothing is merged by itself."""
        first, second = aliased(self._model), aliased(self._model)
        name = _NAME[self._kind].key
        left, right = getattr(first, name), getattr(second, name)
        query = select(first.id, second.id).join(second, first.id < second.id)
        if self._kind is CatalogKind.albums:
            query = query.where(
                getattr(first, "artist_id") == getattr(second, "artist_id")  # noqa: B009
            )
        score = func.similarity(left, right)
        # "%" can use the trigram index. Comparing every name with every other one cannot.
        await self._session.execute(
            select(func.set_config("pg_trgm.similarity_threshold", str(_SIMILAR), True))
        )
        found = await self._session.execute(
            query.where(left.op("%", is_comparison=True)(right))
            .order_by(score.desc())
            .limit(_MAX_SUGGESTIONS)
        )
        pairs = [(a, b) for a, b in found]
        wanted = {entry_id for pair in pairs for entry_id in pair}
        rows = await self._session.scalars(self._query().where(self._model.id.in_(wanted)))
        items = {item.id: item for item in await self._items(list(rows))}
        return [[items[a], items[b]] for a, b in pairs]

    async def merge(self, actor: User, body: Merge) -> CatalogItem:
        keep = await self._get(body.keep_id)
        touched: list[UUID] = []
        for entry_id in dict.fromkeys(body.merge_ids):
            if entry_id == keep.id:
                continue
            entry = await self._get(entry_id)
            touched += await self._song_ids([entry.id])
            if isinstance(entry, Artist):
                await self._merge_albums(entry.id, keep.id)
            await self._move_songs(entry.id, keep.id)
            if keep.artwork_key is None:
                keep.artwork_key = entry.artwork_key
            else:
                await self._images.drop(entry.artwork_key)
            self._record(actor, entry, "merged", into=self._name(keep))
            await self._session.flush()
            await self._session.delete(entry)
        await self._session.flush()
        await refresh_search_text(self._session, touched)
        await self._session.commit()
        return (await self._items([await self._get(keep.id)]))[0]

    async def _merge_albums(self, from_id: UUID, to_id: UUID) -> None:
        """An artist cannot have two albums with the same title, so those are joined."""
        own = {
            album.title.lower(): album.id
            for album in await self._session.scalars(select(Album).where(Album.artist_id == to_id))
        }
        moving = await self._session.scalars(select(Album).where(Album.artist_id == from_id))
        for album in moving.all():
            same = own.get(album.title.lower())
            if same is None:
                album.artist_id = to_id
                continue
            await self._session.execute(
                update(Song).where(Song.album_id == album.id).values(album_id=same)
            )
            await self._images.drop(album.artwork_key)
            await self._session.delete(album)
        await self._session.flush()

    async def _move_songs(self, from_id: UUID, to_id: UUID) -> None:
        column = _SONG_COLUMN[self._kind]
        values: dict[str, UUID] = {column.key: to_id}
        if self._kind is CatalogKind.albums:
            artist_id = await self._session.scalar(select(Album.artist_id).where(Album.id == to_id))
            assert artist_id is not None  # noqa: S101 - the album was just read
            values["artist_id"] = artist_id
        await self._session.execute(update(Song).where(column == from_id).values(values))

    def _query(self) -> Select[Entry]:
        query: Select[Entry] = select(self._model)
        if self._kind is CatalogKind.albums:
            query = query.options(joinedload(Album.artist))
        return query

    async def _get(self, entry_id: UUID) -> Entry:
        entry = await self._session.scalar(
            self._query()
            .where(self._model.id == entry_id)
            .with_for_update(of=self._model)
            .execution_options(populate_existing=True)
        )
        if entry is None:
            raise NotFoundError("This entry does not exist any more.")
        return entry

    async def _song_ids(self, entry_ids: list[UUID]) -> list[UUID]:
        column = _SONG_COLUMN[self._kind]
        return list(await self._session.scalars(select(Song.id).where(column.in_(entry_ids))))

    async def _check_name(self) -> None:
        try:
            await self._session.flush()
        except IntegrityError as error:
            await self._session.rollback()
            raise NameTakenError(
                "This name already exists. Use “Merge duplicates” to join two entries."
            ) from error

    async def _save(
        self, actor: User, entry: Entry, action: str, **details: list[str]
    ) -> CatalogItem:
        await self._check_name()
        await refresh_search_text(self._session, await self._song_ids([entry.id]))
        self._record(actor, entry, action, **details)
        await self._session.commit()
        return (await self._items([await self._get(entry.id)]))[0]

    def _record(self, actor: User, entry: Entry, action: str, **details: str | list[str]) -> None:
        noun = self._kind.removesuffix("s")
        audit.record(
            self._session,
            actor,
            f"{noun}.{action}",
            target_type=noun,
            target_id=entry.id,
            target_name=self._name(entry),
            details=dict(details) or None,
        )

    @staticmethod
    def _name(entry: Entry) -> str:
        return entry.title if isinstance(entry, Album) else entry.name

    async def _counts(
        self, column: ColumnElement[UUID] | ColumnElement[UUID | None], ids: list[UUID]
    ) -> dict[UUID, int]:
        rows = await self._session.execute(
            select(column, func.count()).where(column.in_(ids)).group_by(column)
        )
        return {entry_id: count for entry_id, count in rows if entry_id}

    async def _items(self, entries: list[Entry]) -> list[CatalogItem]:
        ids = [entry.id for entry in entries]
        songs = await self._counts(_SONG_COLUMN[self._kind].expression, ids)
        albums = (
            await self._counts(Album.artist_id.expression, ids)
            if self._kind is CatalogKind.artists
            else {}
        )
        result = []
        for entry in entries:
            item = CatalogItem(
                id=entry.id,
                name=self._name(entry),
                song_count=songs.get(entry.id, 0),
                artwork=await self._present.artwork(entry.artwork_key),
            )
            if isinstance(entry, Artist):
                item.bio, item.album_count = entry.bio, albums.get(entry.id, 0)
            elif isinstance(entry, Album):
                item.artist, item.release_date = entry.artist.name, entry.release_date
            result.append(item)
        return result
