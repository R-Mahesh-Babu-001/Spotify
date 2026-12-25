from typing import Literal

from pydantic import BaseModel


class HealthReport(BaseModel):
    status: Literal["ok"] = "ok"
    test_data: bool = False
    """The browser tests stop unless this is true."""


class DependencyStatus(BaseModel):
    name: Literal["database", "storage"]
    ok: bool


class ReadinessReport(BaseModel):
    ready: bool
    checks: list[DependencyStatus]
