import asyncio
import re
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sqlalchemy import select, update

from app.cli import CommandError, make_owner
from app.models import PasswordResetToken, Role, Session, User, UserStatus
from tests.conftest import PASSWORD, LoginAs

pytestmark = pytest.mark.integration
AUTH = "/api/v1/auth"
ANA = {"email": "Ana@Example.com", "password": PASSWORD, "display_name": " Ana "}


def _cookie(http: AsyncClient) -> str:
    return http.cookies["lowtide_refresh"]


async def _refresh(app: FastAPI, token: str) -> Any:
    """Refresh with exactly this cookie, like another browser would."""
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="https://test",
        cookies={"lowtide_refresh": token},
    ) as other:
        return await other.post(f"{AUTH}/refresh")


async def test_signup_logs_in_as_a_plain_user(live_app: FastAPI, http: AsyncClient) -> None:
    response = await http.post(f"{AUTH}/signup", json=ANA | {"role": "owner"})
    assert response.status_code == 201
    body = response.json()
    assert body["user"]["role"] == "user"
    assert body["user"]["display_name"] == "Ana"
    assert "refresh" not in response.text
    cookie = response.headers["set-cookie"]
    for part in ("HttpOnly", "Secure", "SameSite=strict", "Path=/api/v1/auth"):
        assert part in cookie

    me = await http.get("/api/v1/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.json() == body["user"]
    async with live_app.state.sessions() as session:
        user = await session.scalar(select(User))
        stored = await session.scalar(select(Session))
    assert user.password_hash.startswith("$argon2id$")
    assert _cookie(http).partition(".")[2] not in stored.token_hash


async def test_email_is_unique_in_any_case(http: AsyncClient) -> None:
    await http.post(f"{AUTH}/signup", json=ANA)
    again = await http.post(f"{AUTH}/signup", json=ANA | {"email": "ana@example.com"})
    assert again.status_code == 409
    assert again.json()["code"] == "email_taken"


async def test_short_password_is_refused_without_echo(http: AsyncClient) -> None:
    response = await http.post(f"{AUTH}/signup", json=ANA | {"password": "hunter2"})
    assert response.status_code == 422
    assert "hunter2" not in response.text


async def test_login_does_not_say_what_was_wrong(http: AsyncClient) -> None:
    await http.post(f"{AUTH}/signup", json=ANA)
    good = await http.post(f"{AUTH}/login", json={"email": "ana@example.com", "password": PASSWORD})
    assert good.status_code == 200
    wrong = await http.post(f"{AUTH}/login", json={"email": ANA["email"], "password": "x"})
    unknown = await http.post(f"{AUTH}/login", json={"email": "no@example.com", "password": "x"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json()["detail"] == unknown.json()["detail"]


async def test_admin_login_is_only_for_admins(live_app: FastAPI, http: AsyncClient) -> None:
    await http.post(f"{AUTH}/signup", json=ANA)
    http.cookies.clear()
    body = {"email": ANA["email"], "password": PASSWORD, "admin": True}
    refused = await http.post(f"{AUTH}/login", json=body)
    assert (refused.status_code, refused.json()["code"]) == (403, "not_admin")
    assert "set-cookie" not in refused.headers
    wrong = await http.post(f"{AUTH}/login", json=body | {"password": "x"})
    assert wrong.json()["code"] == "invalid_credentials"

    async with live_app.state.sessions.begin() as session:
        await session.execute(update(User).values(role=Role.viewer))
    allowed = await http.post(f"{AUTH}/login", json=body)
    assert (allowed.status_code, allowed.json()["user"]["role"]) == (200, "viewer")


@pytest.mark.parametrize("token", ["", "abc", "a.b.c"])
async def test_invalid_access_tokens_are_refused(http: AsyncClient, token: str) -> None:
    response = await http.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401
    assert response.headers["content-type"] == "application/problem+json"


async def _time_passes(app: FastAPI) -> None:
    async with app.state.sessions.begin() as session:
        past = datetime.now(UTC) - timedelta(minutes=1)
        await session.execute(update(Session).values(rotated_at=past))


async def test_a_lost_answer_does_not_end_the_login(live_app: FastAPI, http: AsyncClient) -> None:
    await http.post(f"{AUTH}/signup", json=ANA)
    kept = _cookie(http)
    for _ in range(3):  # Weak internet: the answers with the new tokens never arrive.
        assert (await _refresh(live_app, kept)).status_code == 200
        await _time_passes(live_app)
    arrived = await _refresh(live_app, kept)
    assert arrived.status_code == 200
    token = arrived.cookies["lowtide_refresh"]
    assert token != kept
    assert (await _refresh(live_app, token)).status_code == 200


async def test_a_used_up_refresh_token_ends_the_session(
    live_app: FastAPI, http: AsyncClient
) -> None:
    await http.post(f"{AUTH}/signup", json=ANA)
    stolen = _cookie(http)
    assert (await http.post(f"{AUTH}/refresh")).status_code == 200
    assert _cookie(http) != stolen
    latest = await http.post(f"{AUTH}/refresh")  # The new token was used, so it had arrived.

    assert (await _refresh(live_app, stolen)).status_code == 401
    # The real owner is logged out as well: we cannot tell who the thief is.
    assert (await http.post(f"{AUTH}/refresh")).status_code == 401
    headers = {"Authorization": f"Bearer {latest.json()['access_token']}"}
    assert (await http.get("/api/v1/me", headers=headers)).status_code == 401
    async with live_app.state.sessions() as session:
        assert await session.scalar(select(Session.revoke_reason)) == "token_reuse"


async def test_a_copied_token_is_noticed_when_the_owner_returns(
    live_app: FastAPI, http: AsyncClient
) -> None:
    await http.post(f"{AUTH}/signup", json=ANA)
    stolen = _cookie(http)
    assert (await http.post(f"{AUTH}/refresh")).status_code == 200
    await _time_passes(live_app)
    thief = await _refresh(live_app, stolen)
    assert (await http.post(f"{AUTH}/refresh")).status_code == 401
    assert (await _refresh(live_app, thief.cookies["lowtide_refresh"])).status_code == 401


async def test_two_tabs_can_refresh_at_once(live_app: FastAPI, http: AsyncClient) -> None:
    await http.post(f"{AUTH}/signup", json=ANA)
    token = _cookie(http)
    answers = await asyncio.gather(*(_refresh(live_app, token) for _ in range(3)))
    assert [answer.status_code for answer in answers] == [200, 200, 200]
    # Only one of them may receive a new token.
    assert sum("set-cookie" in answer.headers for answer in answers) == 1


async def test_logout_ends_access_at_once(live_app: FastAPI, http: AsyncClient) -> None:
    signup = await http.post(f"{AUTH}/signup", json=ANA)
    headers = {"Authorization": f"Bearer {signup.json()['access_token']}"}
    token = _cookie(http)
    assert (await http.post(f"{AUTH}/logout")).status_code == 204
    assert "lowtide_refresh" not in http.cookies
    assert (await _refresh(live_app, token)).status_code == 401
    assert (await http.get("/api/v1/me", headers=headers)).status_code == 401
    assert (await http.post(f"{AUTH}/logout")).status_code == 204


async def test_blocked_user_is_locked_out(live_app: FastAPI, http: AsyncClient) -> None:
    signup = await http.post(f"{AUTH}/signup", json=ANA)
    async with live_app.state.sessions.begin() as session:
        await session.execute(update(User).values(status=UserStatus.blocked))
    headers = {"Authorization": f"Bearer {signup.json()['access_token']}"}
    assert (await http.get("/api/v1/me", headers=headers)).status_code == 401
    assert (await http.post(f"{AUTH}/refresh")).status_code == 403
    login = await http.post(f"{AUTH}/login", json={"email": ANA["email"], "password": PASSWORD})
    assert login.json()["code"] == "account_blocked"


async def test_password_reset(live_app: FastAPI, http: AsyncClient) -> None:
    sent: list[str] = []

    async def remember(_app: str, _address: str, token: str, _minutes: int) -> None:
        sent.append(token)

    live_app.state.mailer.send_password_reset = remember
    await http.post(f"{AUTH}/signup", json=ANA)
    unknown = await http.post(f"{AUTH}/password/forgot", json={"email": "no@example.com"})
    known = await http.post(f"{AUTH}/password/forgot", json={"email": ANA["email"]})
    assert unknown.status_code == known.status_code == 202
    assert unknown.text == known.text
    assert len(sent) == 1

    body = {"token": sent[0], "password": "a different password"}
    assert (await http.post(f"{AUTH}/password/reset", json=body)).status_code == 204
    assert (await http.post(f"{AUTH}/password/reset", json=body)).status_code == 400
    assert (await http.post(f"{AUTH}/refresh")).status_code == 401  # logged out everywhere
    old = await http.post(f"{AUTH}/login", json={"email": ANA["email"], "password": PASSWORD})
    new = await http.post(
        f"{AUTH}/login", json={"email": ANA["email"], "password": body["password"]}
    )
    assert (old.status_code, new.status_code) == (401, 200)


async def test_expired_reset_link_is_refused(live_app: FastAPI, http: AsyncClient) -> None:
    sent: list[str] = []

    async def remember(_app: str, _address: str, token: str, _minutes: int) -> None:
        sent.append(token)

    live_app.state.mailer.send_password_reset = remember
    await http.post(f"{AUTH}/signup", json=ANA)
    await http.post(f"{AUTH}/password/forgot", json={"email": ANA["email"]})
    async with live_app.state.sessions.begin() as session:
        past = datetime.now(UTC) - timedelta(seconds=1)
        await session.execute(update(PasswordResetToken).values(expires_at=past))
    body = {"token": sent[0], "password": "a different password"}
    response = await http.post(f"{AUTH}/password/reset", json=body)
    assert response.json()["code"] == "invalid_reset_token"


async def test_login_attempts_are_limited(http: AsyncClient) -> None:
    body = {"email": "ana@example.com", "password": "wrong"}
    answers = [await http.post(f"{AUTH}/login", json=body) for _ in range(11)]
    assert [answer.status_code for answer in answers] == [401] * 10 + [429]
    assert int(answers[-1].headers["Retry-After"]) > 0
    assert answers[-1].json()["code"] == "rate_limited"


async def test_signups_are_limited(http: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    # Limits count per clock hour. On a slow connection the test could cross a full hour.
    clock = SimpleNamespace(time=lambda: 1_900_000_000)
    monkeypatch.setattr("app.services.rate_limit.time", clock)
    body = ANA | {"display_name": "Ana"}
    codes = [
        (await http.post(f"{AUTH}/signup", json=body | {"email": f"a{n}@example.com"})).status_code
        for n in range(11)
    ]
    assert codes == [201] * 10 + [429]


async def test_every_admin_endpoint_checks_the_role(
    live_app: FastAPI, http: AsyncClient, login_as: LoginAs
) -> None:
    """New admin endpoints are covered without changing this test."""
    user = await login_as(Role.user)
    viewer = await login_as(Role.viewer)
    checked = 0
    for path, methods in live_app.openapi()["paths"].items():
        if not path.startswith("/api/v1/admin"):
            continue
        for method in methods:
            url = re.sub(r"\{\w+\}", "anything", path)
            assert (await http.request(method, url)).status_code == 401, (method, path)
            refused = await http.request(method, url, headers=user)
            assert refused.status_code == 403, (method, path)
            if method != "get":
                refused = await http.request(method, url, headers=viewer)
                assert refused.status_code == 403, (method, path)
            checked += 1
    assert checked >= 50


async def test_only_owners_change_roles(
    live_app: FastAPI, http: AsyncClient, login_as: LoginAs
) -> None:
    owner, editor, user = [await login_as(r) for r in (Role.owner, Role.editor, Role.user)]
    user_id = (await http.get("/api/v1/me", headers=user)).json()["id"]
    url = f"/api/v1/admin/users/{user_id}/role"
    refused = await http.patch(url, json={"role": "owner"}, headers=editor)
    assert refused.status_code == 403
    changed = await http.patch(url, json={"role": "viewer"}, headers=owner)
    assert changed.json()["role"] == "viewer"
    # The new role counts immediately, with the same access token.
    assert (await http.get("/api/v1/admin/songs", headers=user)).status_code == 200


async def test_the_last_owner_stays(http: AsyncClient, login_as: LoginAs) -> None:
    owner = await login_as(Role.owner)
    owner_id = (await http.get("/api/v1/me", headers=owner)).json()["id"]
    url = f"/api/v1/admin/users/{owner_id}/role"
    response = await http.patch(url, json={"role": "user"}, headers=owner)
    assert response.json()["code"] == "last_owner"


async def test_first_owner_command(live_app: FastAPI, http: AsyncClient) -> None:
    sessions = live_app.state.sessions
    with pytest.raises(CommandError, match="10 characters"):
        await make_owner(sessions, "boss@example.com", "Boss", SecretStr("short"))
    await make_owner(sessions, "boss@example.com", "Boss", SecretStr(PASSWORD))
    login = await http.post(
        f"{AUTH}/login", json={"email": "boss@example.com", "password": PASSWORD}
    )
    assert login.json()["user"]["role"] == "owner"
    with pytest.raises(CommandError, match="already an owner"):
        await make_owner(sessions, "second@example.com", "Second", SecretStr(PASSWORD))


async def test_a_new_visitor_is_not_an_error(http: AsyncClient) -> None:
    response = await http.post(f"{AUTH}/refresh")
    assert (response.status_code, response.content) == (204, b"")
