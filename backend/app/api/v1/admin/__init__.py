"""Admin endpoints. Every one names the role it needs; a test calls each without it.

Viewers read the catalog and the numbers. Editors also change content and see listeners.
Owners also block and delete accounts, choose the team, and change settings.
"""

from fastapi import APIRouter

from app.api.v1.admin import content, reports, songs, system, users

router = APIRouter(prefix="/admin", tags=["admin"])
for part in (songs, content, reports, users, system):
    router.include_router(part.router)
