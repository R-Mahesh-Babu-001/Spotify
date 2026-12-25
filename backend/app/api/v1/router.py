from fastapi import APIRouter

from app.api.v1 import admin, auth, community, library, songs
from app.schemas.problem import Problem

# Documents the one error body, so that generated clients know it.
router = APIRouter(
    prefix="/api/v1",
    responses={422: {"model": Problem}, "default": {"model": Problem, "description": "Error"}},
)
router.include_router(auth.router)
router.include_router(auth.me_router)
router.include_router(library.router)
router.include_router(songs.router)
router.include_router(community.router)
router.include_router(admin.router)
