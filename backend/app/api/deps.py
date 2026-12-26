"""Shared dependencies: database session, services, and who is asking."""

from collections.abc import AsyncGenerator, Awaitable, Callable
from typing import Annotated

from fastapi import Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import ConflictError, ForbiddenError, UnauthorizedError
from app.models import Role, User
from app.services.auth import AuthService
from app.services.images import ImageService
from app.services.presenter import Presenter
from app.services.processing import SongProcessor
from app.services.rate_limit import RateLimiter
from app.services.uploads import UploadService
from app.storage.client import ObjectStorage

_bearer = HTTPBearer(auto_error=False, description="Access token from login or refresh")


async def _db(request: Request) -> AsyncGenerator[AsyncSession]:
    async with request.app.state.sessions() as session:
        yield session


def _settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def _storage(request: Request) -> ObjectStorage:
    storage: ObjectStorage = request.app.state.storage
    return storage


def _processor(request: Request) -> SongProcessor:
    processor: SongProcessor = request.app.state.processor
    return processor


def _limiter(request: Request) -> RateLimiter:
    return RateLimiter(request.app.state.sessions)


type Db = Annotated[AsyncSession, Depends(_db)]
type AppSettings = Annotated[Settings, Depends(_settings)]
type Storage = Annotated[ObjectStorage, Depends(_storage)]
type Processor = Annotated[SongProcessor, Depends(_processor)]
type Limiter = Annotated[RateLimiter, Depends(_limiter)]


def _auth(session: Db, settings: AppSettings) -> AuthService:
    return AuthService(session, settings)


def _uploads(session: Db, storage: Storage, settings: AppSettings) -> UploadService:
    return UploadService(session, storage, settings)


def _images(session: Db, storage: Storage, settings: AppSettings) -> ImageService:
    return ImageService(session, storage, settings)


def _presenter(storage: Storage) -> Presenter:
    return Presenter(storage)


type Auth = Annotated[AuthService, Depends(_auth)]
type Uploads = Annotated[UploadService, Depends(_uploads)]
type Images = Annotated[ImageService, Depends(_images)]
type Present = Annotated[Presenter, Depends(_presenter)]


def client_address(request: Request, settings: AppSettings) -> str:
    """Behind a proxy, only a header that the proxy always overwrites can be trusted."""
    if settings.client_ip_header:
        address = request.headers.get(settings.client_ip_header, "").strip()
        if address:
            return address[:64]
    return request.client.host if request.client else "unknown"


type Address = Annotated[str, Depends(client_address)]


async def _current_user(
    auth: Auth, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
) -> User:
    if credentials is None:
        raise UnauthorizedError("Please log in.", headers={"WWW-Authenticate": "Bearer"})
    return await auth.authenticate(credentials.credentials)


def require_role(role: Role) -> Callable[..., Awaitable[User]]:
    async def check(user: Annotated[User, Depends(_current_user)]) -> User:
        if not user.role.includes(role):
            raise ForbiddenError("Your role does not allow this.")
        return user

    return check


type CurrentUser = Annotated[User, Depends(_current_user)]
type Viewer = Annotated[User, Depends(require_role(Role.viewer))]
type Editor = Annotated[User, Depends(require_role(Role.editor))]
type Owner = Annotated[User, Depends(require_role(Role.owner))]


class NoEmailError(ConflictError):
    code = "email_not_set_up"


def require_email(settings: AppSettings) -> None:
    """For everything that ends in an email: a clear answer, not a link that never arrives."""
    if not settings.sends_email:
        raise NoEmailError("This app cannot send emails yet.")


type Cursor = Annotated[str | None, Query(max_length=64)]
type PageSize = Annotated[int, Query(ge=1, le=100)]
