from typing import Literal

from pydantic import BaseModel


class HealthReport(BaseModel):
    status: Literal["ok"] = "ok"


class DependencyStatus(BaseModel):
    name: Literal["database", "redis", "storage"]
    ok: bool


class ReadinessReport(BaseModel):
    ready: bool
    checks: list[DependencyStatus]
