from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession
from structlog.contextvars import get_contextvars

from app.models import AuditEntry, User


def record(
    session: AsyncSession,
    actor: User,
    action: str,
    *,
    target_type: str,
    target_id: UUID | None = None,
    target_name: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    """Add an audit entry to the current transaction: both are saved, or neither."""
    session.add(
        AuditEntry(
            actor_id=actor.id,
            actor_name=actor.display_name,
            action=action,
            target_type=target_type,
            target_id=target_id,
            target_name=target_name,
            details=details,
            request_id=get_contextvars().get("request_id"),
        )
    )
