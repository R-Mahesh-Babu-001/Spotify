"""Liveness and readiness. Unversioned, for orchestrators and the status screen."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app.schemas.health import HealthReport, ReadinessReport
from app.services.readiness import ReadinessService

router = APIRouter(tags=["ops"])


def get_readiness_service(request: Request) -> ReadinessService:
    service: ReadinessService = request.app.state.readiness
    return service


@router.get("/health", operation_id="getHealth")
async def health(request: Request) -> HealthReport:
    return HealthReport(test_data=request.app.state.settings.allow_test_data)


@router.get("/ready", operation_id="getReadiness", responses={503: {"model": ReadinessReport}})
async def ready(
    response: Response,
    service: Annotated[ReadinessService, Depends(get_readiness_service)],
) -> ReadinessReport:
    report = await service.report()
    response.headers["Cache-Control"] = "no-store"
    if not report.ready:
        response.status_code = 503
    return report
