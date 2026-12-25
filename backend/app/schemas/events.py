from typing import Annotated
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field

from app.models import DeviceType

_DAY_MS = 86_400_000


class PlayIn(BaseModel):
    """One listen to one song. Send it again with the same `id` while it goes on, or to retry."""

    id: UUID
    song_id: UUID
    app_session_id: UUID | None = None
    started_at: AwareDatetime
    played_ms: Annotated[int, Field(ge=0, le=_DAY_MS, description="Time heard, without pauses")]
    completed: bool = False
    skipped: bool = False
    source: Annotated[str, Field(max_length=40)] | None = None


class AppSessionIn(BaseModel):
    """A visit to the app. `active_ms` is the total so far, never the time since the last one."""

    id: UUID
    device_type: DeviceType
    started_at: AwareDatetime
    active_ms: Annotated[int, Field(ge=0, le=30 * _DAY_MS)]


class EventsIn(BaseModel):
    # The clock of the device, so that a wrong clock does not change the times.
    sent_at: AwareDatetime
    app_session: AppSessionIn | None = None
    plays: Annotated[list[PlayIn], Field(max_length=100)] = []
