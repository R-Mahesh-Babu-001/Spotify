from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Cookie, Depends, Header, Request, Response

from app.api.deps import Address, AppSettings, Auth, CurrentUser, Db, Limiter, require_email
from app.core.config import Settings
from app.schemas.auth import (
    AccessToken,
    ForgotPasswordRequest,
    LoginRequest,
    ProfileUpdate,
    ResetPasswordRequest,
    SignupRequest,
    UserOut,
)
from app.services import rate_limit, users
from app.services.auth import Login, send_reset_link

COOKIE = "lowtide_refresh"
COOKIE_PATH = "/api/v1/auth"

router = APIRouter(prefix="/auth", tags=["auth"])
me_router = APIRouter(tags=["me"])

type UserAgent = Annotated[str | None, Header(include_in_schema=False)]
type RefreshCookie = Annotated[str | None, Cookie(alias=COOKIE, include_in_schema=False)]


def _answer(response: Response, settings: Settings, login: Login) -> AccessToken:
    response.headers["Cache-Control"] = "no-store"
    if login.refresh_token:
        response.set_cookie(
            COOKIE,
            login.refresh_token,
            max_age=settings.refresh_token_days * 86400,
            path=COOKIE_PATH,
            httponly=True,
            secure=settings.cookie_secure,
            samesite="strict",
        )
    return AccessToken(
        access_token=login.access_token,
        expires_in=settings.access_token_minutes * 60,
        user=UserOut.model_validate(login.user),
    )


@router.post("/signup", operation_id="signup", status_code=201)
async def signup(
    body: SignupRequest,
    response: Response,
    auth: Auth,
    settings: AppSettings,
    limiter: Limiter,
    address: Address,
    user_agent: UserAgent = None,
) -> AccessToken:
    await limiter.hit(rate_limit.SIGNUP_PER_ADDRESS, address)
    password = body.password.get_secret_value()
    login = await auth.signup(body.email, password, body.display_name, user_agent)
    return _answer(response, settings, login)


@router.post("/login", operation_id="login")
async def login(
    body: LoginRequest,
    response: Response,
    auth: Auth,
    settings: AppSettings,
    limiter: Limiter,
    address: Address,
    user_agent: UserAgent = None,
) -> AccessToken:
    await limiter.hit(rate_limit.LOGIN_PER_ADDRESS, address)
    # Per address too, so strangers cannot lock somebody out of their account.
    await limiter.hit(rate_limit.LOGIN_PER_ACCOUNT, f"{body.email}|{address}")
    password = body.password.get_secret_value()
    result = await auth.login(body.email, password, user_agent, admin=body.admin)
    return _answer(response, settings, result)


@router.post(
    "/refresh",
    operation_id="refresh",
    response_model=AccessToken,
    responses={204: {"description": "Nobody is logged in on this device"}},
)
async def refresh(
    response: Response, auth: Auth, settings: AppSettings, token: RefreshCookie = None
) -> AccessToken | Response:
    if token is None:
        return Response(status_code=204)  # Every new visitor asks. That is not an error.
    return _answer(response, settings, await auth.refresh(token))


@router.post("/logout", operation_id="logout", status_code=204)
async def logout(
    response: Response, auth: Auth, settings: AppSettings, token: RefreshCookie = None
) -> None:
    await auth.logout(token)
    response.delete_cookie(
        COOKIE, path=COOKIE_PATH, httponly=True, secure=settings.cookie_secure, samesite="strict"
    )


@router.post(
    "/password/forgot",
    operation_id="forgotPassword",
    status_code=202,
    dependencies=[Depends(require_email)],
)
async def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    background: BackgroundTasks,
    limiter: Limiter,
    address: Address,
) -> None:
    """The answer is the same whether or not the account exists."""
    await limiter.hit(rate_limit.RESET_PER_ADDRESS, address)
    await limiter.hit(rate_limit.RESET_PER_ACCOUNT, body.email)
    state = request.app.state
    background.add_task(send_reset_link, state.sessions, state.mailer, body.email)


@router.post("/password/reset", operation_id="resetPassword", status_code=204)
async def reset_password(
    body: ResetPasswordRequest, auth: Auth, limiter: Limiter, address: Address
) -> None:
    await limiter.hit(rate_limit.RESET_PER_ADDRESS, address)
    await auth.reset_password(body.token, body.password.get_secret_value())


@me_router.get("/me", operation_id="getMe")
async def me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)


@me_router.patch("/me", operation_id="updateMe")
async def update_me(user: CurrentUser, session: Db, body: ProfileUpdate) -> UserOut:
    return UserOut.model_validate(await users.rename(session, user, body.display_name))
