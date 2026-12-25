from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from app.api.deps import Db, Editor, Present, Viewer
from app.schemas.admin import ActivityItem, Analytics, Dashboard, Period
from app.services.reports import Reports

router = APIRouter()


def _reports(session: Db, present: Present) -> Reports:
    return Reports(session, present)


type ReportsDep = Annotated[Reports, Depends(_reports)]


@router.get("/dashboard", operation_id="getDashboard")
async def dashboard(_: Viewer, reports: ReportsDep, period: Period = Period.week) -> Dashboard:
    return await reports.dashboard(period)


@router.get("/activity", operation_id="getActivity")
async def activity(
    _: Editor, reports: ReportsDep, limit: Annotated[int, Query(ge=1, le=50)] = 10
) -> list[ActivityItem]:
    """Names listeners, so viewers do not get it."""
    return await reports.activity(limit)


@router.get("/analytics", operation_id="getAnalytics")
async def analytics(_: Viewer, reports: ReportsDep, period: Period = Period.week) -> Analytics:
    return await reports.analytics(period)


@router.get(
    "/analytics.csv",
    operation_id="exportAnalytics",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
)
async def export(_: Viewer, reports: ReportsDep, period: Period = Period.week) -> Response:
    return Response(
        await reports.export(period),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="analytics-{period}.csv"',
            "Cache-Control": "no-store",
        },
    )
