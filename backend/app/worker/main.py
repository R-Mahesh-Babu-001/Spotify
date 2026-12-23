"""Background worker: `arq app.worker.main.WorkerSettings`."""

from typing import Any, ClassVar

import structlog
from arq import cron
from arq.connections import RedisSettings
from arq.cron import CronJob

from app.core.config import get_settings
from app.core.logging import configure_logging

log = structlog.stdlib.get_logger("app.worker")


async def startup(_: dict[Any, Any]) -> None:
    settings = get_settings()
    configure_logging(settings.log_level, json_logs=settings.environment == "production")
    log.info("worker_started")


async def heartbeat(ctx: dict[Any, Any]) -> None:  # noqa: ARG001 - arq passes it by name
    log.debug("worker_heartbeat")


class WorkerSettings:
    on_startup = startup
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    # arq needs at least one job. Track processing is added in phase 3.
    cron_jobs: ClassVar[list[CronJob]] = [cron(heartbeat, second=0)]
    health_check_interval = 30
    max_jobs = 2
