from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.models import Role, User
from app.services import audit


class LastOwnerError(ConflictError):
    code = "last_owner"


async def change_role(session: AsyncSession, actor: User, user_id: UUID, role: Role) -> User:
    # Locking all owners stops two owners from demoting each other at the same moment.
    owners = (
        await session.scalars(
            select(User.id).where(User.role == Role.owner).order_by(User.id).with_for_update()
        )
    ).all()
    user = await session.get(User, user_id, populate_existing=True)
    if user is None:
        raise NotFoundError("This user does not exist.")
    if user.role is Role.owner and role is not Role.owner and len(owners) == 1:
        raise LastOwnerError("Lowtide needs at least one owner. Choose another owner first.")
    if user.role is not role:
        audit.record(
            session,
            actor,
            "user.role_changed",
            target_type="user",
            target_id=user.id,
            target_name=user.display_name,
            details={"from": user.role, "to": role},
        )
        user.role = role
    await session.commit()
    return user


async def rename(session: AsyncSession, user: User, display_name: str) -> User:
    user.display_name = display_name
    await session.commit()
    return user
