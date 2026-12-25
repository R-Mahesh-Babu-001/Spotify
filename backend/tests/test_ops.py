import asyncio

from fastapi import FastAPI
from httpx import AsyncClient

from app.services.readiness import ReadinessService


async def _up() -> None:
    return None


async def _down() -> None:
    raise ConnectionError("postgres://user:hunter2@db refused")


async def _hangs() -> None:
    await asyncio.sleep(60)


async def test_health(client: AsyncClient) -> None:
    response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "test_data": False}


async def test_ready_when_all_dependencies_respond(app: FastAPI, client: AsyncClient) -> None:
    app.state.readiness = ReadinessService({"database": _up, "storage": _up})
    response = await client.get("/ready")
    assert response.status_code == 200
    assert response.json()["ready"] is True


async def test_not_ready_hides_the_reason(app: FastAPI, client: AsyncClient) -> None:
    app.state.readiness = ReadinessService({"database": _down, "storage": _up})
    response = await client.get("/ready")
    assert response.status_code == 503
    assert response.json() == {
        "ready": False,
        "checks": [{"name": "database", "ok": False}, {"name": "storage", "ok": True}],
    }
    assert "hunter2" not in response.text


async def test_hanging_dependency_times_out() -> None:
    report = await ReadinessService({"storage": _hangs}, timeout=0.05).report()
    assert report.ready is False
