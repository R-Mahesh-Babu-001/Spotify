from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request

from app.api.deps import Cursor, Db, Editor, Limiter, Owner, PageSize, Present, require_email
from app.core.pagination import Page
from app.schemas.admin import (
    AuditOut,
    Invite,
    MessageIn,
    StatusUpdate,
    TeamMember,
    UserDetails,
    UserFilter,
    UserPlay,
    UserRow,
    UserVisit,
)
from app.schemas.auth import RoleUpdate, UserOut
from app.services import rate_limit, users
from app.services.auth import send_invite_link, send_reset_link
from app.services.users import UserDirectory

router = APIRouter()


def _directory(session: Db, present: Present) -> UserDirectory:
    return UserDirectory(session, present)


type Directory = Annotated[UserDirectory, Depends(_directory)]


@router.get("/users", operation_id="listUsers")
async def list_users(
    _: Editor,
    directory: Directory,
    show: UserFilter = UserFilter.all,
    q: Annotated[str | None, Query(max_length=100)] = None,
    cursor: Cursor = None,
    limit: PageSize = 30,
) -> Page[UserRow]:
    rows, following = await directory.page(show, q, cursor, limit)
    return Page(items=rows, next_cursor=following)


@router.get("/users/{user_id}", operation_id="getUser")
async def get_user(_: Editor, directory: Directory, user_id: UUID) -> UserDetails:
    return await directory.details(user_id)


@router.get("/users/{user_id}/plays", operation_id="getUserPlays")
async def get_plays(
    _: Editor, directory: Directory, user_id: UUID, cursor: Cursor = None, limit: PageSize = 20
) -> Page[UserPlay]:
    items, following = await directory.plays(user_id, cursor, limit)
    return Page(items=items, next_cursor=following)


@router.get("/users/{user_id}/visits", operation_id="getUserVisits")
async def get_visits(
    _: Editor, directory: Directory, user_id: UUID, limit: PageSize = 30
) -> list[UserVisit]:
    return await directory.visits(user_id, limit)


@router.post("/users/{user_id}/message", operation_id="messageUser", status_code=204)
async def message(user: Editor, session: Db, user_id: UUID, body: MessageIn) -> None:
    await users.send_message(session, user, user_id, body)


@router.post(
    "/users/{user_id}/password-reset",
    operation_id="sendPasswordReset",
    status_code=202,
    dependencies=[Depends(require_email)],
)
async def password_reset(
    user: Editor,
    session: Db,
    user_id: UUID,
    request: Request,
    background: BackgroundTasks,
    limiter: Limiter,
) -> None:
    """The link goes to the user's own address. Nobody in the team sees it."""
    await limiter.hit(rate_limit.RESET_BY_ADMIN, str(user_id))
    email = await users.note_password_reset(session, user, user_id)
    state = request.app.state
    background.add_task(send_reset_link, state.sessions, state.mailer, email)


@router.patch("/users/{user_id}/status", operation_id="changeUserStatus", status_code=204)
async def change_status(user: Owner, session: Db, user_id: UUID, body: StatusUpdate) -> None:
    await users.set_status(session, user, user_id, body.status)


@router.delete("/users/{user_id}", operation_id="deleteUser", status_code=204)
async def delete_user(user: Owner, session: Db, user_id: UUID) -> None:
    await users.delete_user(session, user, user_id)


@router.patch("/users/{user_id}/role", operation_id="changeRole")
async def update_role(user: Owner, session: Db, user_id: UUID, body: RoleUpdate) -> UserOut:
    return UserOut.model_validate(await users.change_role(session, user, user_id, body.role))


@router.get("/team", operation_id="listTeam")
async def list_team(_: Owner, session: Db) -> list[TeamMember]:
    return await users.team(session)


@router.post(
    "/team",
    operation_id="inviteToTeam",
    status_code=202,
    dependencies=[Depends(require_email)],
)
async def invite(
    user: Owner, session: Db, body: Invite, request: Request, background: BackgroundTasks
) -> None:
    """Sends a link for choosing a password. The role works from then on."""
    email = await users.invite(session, user, body)
    state = request.app.state
    background.add_task(send_invite_link, state.sessions, state.mailer, email)


@router.get("/audit-log", operation_id="getAuditLog")
async def audit_log(
    _: Owner, session: Db, cursor: Cursor = None, limit: PageSize = 20
) -> Page[AuditOut]:
    entries, following = await users.audit_log(session, cursor, limit)
    return Page(items=[AuditOut.model_validate(entry) for entry in entries], next_cursor=following)
