from http import HTTPStatus

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from pydantic import BaseModel

from app.core.errors import AppError


class TeapotError(AppError):
    status = HTTPStatus.IM_A_TEAPOT
    code = "teapot"


class Login(BaseModel):
    password: int


@pytest.fixture
def app(app: FastAPI) -> FastAPI:
    @app.get("/boom")
    async def boom() -> None:
        raise RuntimeError("secret detail")

    @app.get("/teapot")
    async def teapot() -> None:
        raise TeapotError("Short and stout.")

    @app.post("/login")
    async def login(_: Login) -> None:
        return None

    return app


async def test_app_error_becomes_a_problem(client: AsyncClient) -> None:
    response = await client.get("/teapot", headers={"X-Request-ID": "request-1234"})
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json() == {
        "type": "about:blank",
        "title": "I'm a Teapot",
        "status": 418,
        "code": "teapot",
        "detail": "Short and stout.",
        "request_id": "request-1234",
    }


async def test_unknown_route_uses_the_same_format(client: AsyncClient) -> None:
    response = await client.get("/api/v1/nope")
    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


async def test_unhandled_error_hides_details_but_has_an_id(client: AsyncClient) -> None:
    response = await client.get("/boom")
    assert response.status_code == 500
    assert response.json()["code"] == "internal_error"
    assert response.json()["request_id"] == response.headers["X-Request-ID"]
    assert "secret detail" not in response.text


async def test_validation_error_does_not_echo_input(client: AsyncClient) -> None:
    response = await client.post("/login", json={"password": "hunter2"})
    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "body.password"
    assert "hunter2" not in response.text


async def test_malformed_request_id_is_replaced(client: AsyncClient) -> None:
    response = await client.get("/health", headers={"X-Request-ID": "bad id {}"})
    assert len(response.headers["X-Request-ID"]) == 32


async def test_cors_refuses_unknown_origins(client: AsyncClient) -> None:
    response = await client.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in response.headers
