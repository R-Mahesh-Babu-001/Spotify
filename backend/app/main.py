from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

import structlog
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import text

from app.api import ops
from app.api.v1.router import router as v1_router
from app.core.config import APP_NAME, Settings, get_settings
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.core.middleware import REQUEST_ID_HEADER, RequestContextMiddleware
from app.core.protection import BodyLimitMiddleware, SecurityHeadersMiddleware
from app.db.session import create_engine, create_sessions
from app.services.mail import Mailer
from app.services.processing import SongProcessor
from app.services.readiness import ReadinessService
from app.storage.client import ObjectStorage, StorageRefusedError
from app.web import serve_web

log = structlog.stdlib.get_logger("app.main")


async def _allow_own_addresses(storage: ObjectStorage, settings: Settings) -> None:
    """Without this, browsers may not upload to storage. The rest of the app works anyway."""
    try:
        await storage.open_for_uploads([settings.app_url, *settings.cors_origins])
    except StorageRefusedError as error:
        log.error("storage_refused", reason=error.reason, check="S3_ACCESS_KEY and S3_SECRET_KEY")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level, json_logs=settings.environment == "production")

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
        engine = create_engine(settings.database_url.get_secret_value())
        sessions = create_sessions(engine)

        async def ping_database() -> None:
            async with engine.connect() as connection:
                await connection.execute(text("SELECT 1"))

        async with ObjectStorage(settings) as storage:
            processor = SongProcessor(sessions, storage, settings)
            app.state.sessions = sessions
            app.state.storage = storage
            app.state.processor = processor
            app.state.mailer = Mailer(settings)
            app.state.readiness = ReadinessService(
                {"database": ping_database, "storage": storage.ping}
            )
            if settings.environment != "test":
                processor.start_recovery()
                await _allow_own_addresses(storage, settings)
            try:
                yield
            finally:
                await processor.close()
                await engine.dispose()

    show_docs = settings.environment != "production"
    app = FastAPI(
        title=f"{APP_NAME} API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if show_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if show_docs else None,
    )
    app.state.settings = settings
    # The last one added sees a request first.
    app.add_middleware(BodyLimitMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", REQUEST_ID_HEADER],
        expose_headers=[REQUEST_ID_HEADER],
    )
    app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(SecurityHeadersMiddleware, settings=settings)
    register_error_handlers(app)
    app.include_router(ops.router)
    app.include_router(v1_router)
    if settings.web_dir:
        serve_web(app, Path(settings.web_dir))
    return app
