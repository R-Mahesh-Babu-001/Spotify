"""Checks whether the services the API depends on can be reached."""

import asyncio
from collections.abc import Awaitable, Callable, Mapping
from typing import Literal

import structlog

from app.schemas.health import DependencyStatus, ReadinessReport

type DependencyName = Literal["database", "redis", "storage"]
type Probe = Callable[[], Awaitable[object]]

log = structlog.stdlib.get_logger("app.readiness")


class ReadinessService:
    def __init__(self, probes: Mapping[DependencyName, Probe], timeout: float = 3.0) -> None:
        self._probes = probes
        self._timeout = timeout

    async def _check(self, name: DependencyName, probe: Probe) -> DependencyStatus:
        try:
            async with asyncio.timeout(self._timeout):
                await probe()
        except Exception as error:
            # The reason goes to the log only: this endpoint is public.
            log.warning("dependency_unavailable", dependency=name, error=repr(error))
            return DependencyStatus(name=name, ok=False)
        return DependencyStatus(name=name, ok=True)

    async def report(self) -> ReadinessReport:
        checks = await asyncio.gather(*(self._check(n, p) for n, p in self._probes.items()))
        return ReadinessReport(ready=all(check.ok for check in checks), checks=list(checks))
