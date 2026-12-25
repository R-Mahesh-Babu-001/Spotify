"""Pictures, artists, albums, genres, official playlists and the Home screen."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.api.deps import Cursor, Db, Editor, Images, Limiter, PageSize, Present, Processor, Viewer
from app.core.pagination import CountedPage
from app.schemas.admin import (
    BannerSave,
    CatalogCreate,
    CatalogItem,
    CatalogKind,
    CatalogUpdate,
    HomeSetup,
    ImageUpload,
    ImageUploadStarted,
    Merge,
    OfficialPlaylist,
    OfficialPlaylistDetails,
    OfficialPlaylistSave,
    SectionOrder,
    SectionUpdate,
)
from app.services import rate_limit
from app.services.catalog import CatalogService
from app.services.home_manager import HomeManager
from app.services.official_playlists import OfficialPlaylists

router = APIRouter()


def _catalog(session: Db, present: Present, images: Images, kind: CatalogKind) -> CatalogService:
    return CatalogService(session, present, images, kind)


def _playlists(session: Db, present: Present, images: Images) -> OfficialPlaylists:
    return OfficialPlaylists(session, present, images)


def _home(session: Db, present: Present, images: Images) -> HomeManager:
    return HomeManager(session, present, images)


type Catalog = Annotated[CatalogService, Depends(_catalog)]
type Playlists = Annotated[OfficialPlaylists, Depends(_playlists)]
type Home = Annotated[HomeManager, Depends(_home)]


@router.post("/images", operation_id="startImageUpload", status_code=201)
async def start_image(
    user: Editor, body: ImageUpload, images: Images, limiter: Limiter
) -> ImageUploadStarted:
    await limiter.hit(rate_limit.UPLOAD_PER_USER, str(user.id))
    return await images.start(user, body)


@router.get("/catalog/{kind}", operation_id="listCatalog")
async def list_catalog(
    _: Viewer,
    catalog: Catalog,
    q: Annotated[str | None, Query(max_length=100)] = None,
    cursor: Cursor = None,
    limit: PageSize = 50,
) -> CountedPage[CatalogItem]:
    items, following, total = await catalog.items(q, cursor, limit)
    return CountedPage(items=items, next_cursor=following, total=total)


@router.get("/catalog/{kind}/duplicates", operation_id="listDuplicates")
async def list_duplicates(_: Viewer, catalog: Catalog) -> list[list[CatalogItem]]:
    """Pairs of entries whose names are nearly the same."""
    return await catalog.duplicates()


@router.post("/catalog/{kind}/merge", operation_id="mergeCatalog")
async def merge_catalog(
    user: Editor, catalog: Catalog, processor: Processor, body: Merge
) -> CatalogItem:
    item = await catalog.merge(user, body)
    processor.delete_files()
    return item


@router.post("/catalog/{kind}", operation_id="createCatalogItem", status_code=201)
async def create_catalog_item(
    user: Editor, catalog: Catalog, processor: Processor, body: CatalogCreate
) -> CatalogItem:
    item = await catalog.create(user, body)
    processor.delete_files()
    return item


@router.patch("/catalog/{kind}/{item_id}", operation_id="updateCatalogItem")
async def update_catalog_item(
    user: Editor, catalog: Catalog, processor: Processor, item_id: UUID, body: CatalogUpdate
) -> CatalogItem:
    item = await catalog.update(user, item_id, body)
    processor.delete_files()
    return item


@router.delete("/catalog/{kind}/{item_id}", operation_id="deleteCatalogItem", status_code=204)
async def delete_catalog_item(
    user: Editor, catalog: Catalog, processor: Processor, item_id: UUID
) -> None:
    await catalog.delete(user, item_id)
    processor.delete_files()


@router.get("/playlists", operation_id="listOfficialPlaylists")
async def list_playlists(_: Viewer, playlists: Playlists) -> list[OfficialPlaylist]:
    return await playlists.items()


@router.get("/playlists/{playlist_id}", operation_id="getOfficialPlaylist")
async def get_playlist(
    _: Viewer, playlists: Playlists, playlist_id: UUID
) -> OfficialPlaylistDetails:
    return await playlists.details(playlist_id)


@router.post("/playlists", operation_id="createOfficialPlaylist", status_code=201)
async def create_playlist(
    user: Editor, playlists: Playlists, processor: Processor, body: OfficialPlaylistSave
) -> OfficialPlaylistDetails:
    saved = await playlists.save(user, None, body)
    processor.delete_files()
    return saved


@router.put("/playlists/{playlist_id}", operation_id="saveOfficialPlaylist")
async def save_playlist(
    user: Editor,
    playlists: Playlists,
    processor: Processor,
    playlist_id: UUID,
    body: OfficialPlaylistSave,
) -> OfficialPlaylistDetails:
    saved = await playlists.save(user, playlist_id, body)
    processor.delete_files()
    return saved


@router.delete("/playlists/{playlist_id}", operation_id="deleteOfficialPlaylist", status_code=204)
async def delete_playlist(
    user: Editor, playlists: Playlists, processor: Processor, playlist_id: UUID
) -> None:
    await playlists.delete(user, playlist_id)
    processor.delete_files()


@router.get("/home", operation_id="getHomeSetup")
async def get_home(_: Viewer, home: Home) -> HomeSetup:
    return await home.setup()


@router.put("/home/order", operation_id="reorderHome")
async def reorder_home(user: Editor, home: Home, body: SectionOrder) -> HomeSetup:
    await home.reorder(user, body)
    return await home.setup()


@router.patch("/home/sections/{section_id}", operation_id="updateHomeSection")
async def update_section(
    user: Editor, home: Home, section_id: UUID, body: SectionUpdate
) -> HomeSetup:
    await home.update(user, section_id, body)
    return await home.setup()


@router.put("/home/banner", operation_id="saveBanner")
async def save_banner(
    user: Editor, home: Home, processor: Processor, body: BannerSave
) -> HomeSetup:
    await home.save_banner(user, body)
    processor.delete_files()
    return await home.setup()


@router.delete("/home/banner", operation_id="removeBanner")
async def remove_banner(user: Editor, home: Home, processor: Processor) -> HomeSetup:
    await home.remove_banner(user)
    processor.delete_files()
    return await home.setup()
