"""Application settings, read from environment variables."""

import os
import re
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BeforeValidator, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOCAL_SECRET_MARKER = "local-only"  # noqa: S105 - a marker, not a credential
POOLER_MARKER = "-pooler."
_HTTPS_ORIGIN = re.compile(r"https://[a-z0-9.-]+(:\d+)?")

type Optional[T] = Annotated[T | None, BeforeValidator(lambda value: value or None)]


# Everything uses .env. Set ENV_FILE only to run one command with another settings file.
ENV_FILE = os.environ.get("ENV_FILE") or ".env"


# Until an owner saves another name in Admin > Settings. The web app has a copy: lib/app-name.ts
APP_NAME = "Music"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        extra="ignore",
        hide_input_in_errors=True,  # Errors must not print passwords and keys.
    )

    environment: Literal["development", "test", "production"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    app_url: str = "http://localhost:5173"
    cors_origins: list[str] = Field(default_factory=list)
    web_dir: str = ""
    client_ip_header: str = ""
    allow_test_data: bool = False

    database_url: SecretStr
    database_direct_url: SecretStr
    test_database_url: Optional[SecretStr] = None
    restore_database_url: Optional[SecretStr] = None
    pg_dump_path: str = "pg_dump"
    pg_restore_path: str = "pg_restore"

    auth_secret: SecretStr = Field(min_length=32)
    access_token_minutes: int = Field(default=10, ge=1, le=60)
    refresh_token_days: int = Field(default=30, ge=1, le=90)
    cookie_secure: bool = True

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_from: str = f"{APP_NAME} <no-reply@localhost>"

    s3_endpoint_url: str
    s3_public_endpoint_url: str = ""
    s3_region: str = "auto"
    s3_bucket: str
    s3_access_key: str
    s3_secret_key: SecretStr

    upload_max_mb: int = Field(default=200, ge=1)
    upload_url_seconds: int = Field(default=900, ge=60, le=3600)
    stream_url_seconds: int = Field(default=900, ge=60, le=3600)
    storage_limit_gb: float = Field(default=9.5, gt=0)
    audio_enable_256k: bool = False
    audio_keep_originals: bool = False
    ffmpeg_path: str = "ffmpeg"
    ffprobe_path: str = "ffprobe"

    @property
    def storage_limit_bytes(self) -> int:
        return int(self.storage_limit_gb * 1_000_000_000)

    @property
    def upload_max_bytes(self) -> int:
        return self.upload_max_mb * 1_000_000

    @model_validator(mode="after")
    def reject_pooled_migrations(self) -> Self:
        if POOLER_MARKER in self.database_direct_url.get_secret_value():
            msg = "DATABASE_DIRECT_URL must be the direct connection, without -pooler in the host"
            raise ValueError(msg)
        return self

    @model_validator(mode="after")
    def keep_test_data_out(self) -> Self:
        if self.allow_test_data and (
            self.environment == "production" or "test" not in self.s3_bucket
        ):
            msg = "ALLOW_TEST_DATA needs a test bucket, with test in its name, and never production"
            raise ValueError(msg)
        return self

    @model_validator(mode="after")
    def reject_unsafe_production_values(self) -> Self:
        if self.environment != "production":
            return self
        for name in ("auth_secret", "s3_secret_key"):
            if LOCAL_SECRET_MARKER in getattr(self, name).get_secret_value():
                msg = f"{name.upper()} still has its local development value"
                raise ValueError(msg)
        if "*" in self.cors_origins:
            msg = "Wildcard CORS origins are not allowed in production"
            raise ValueError(msg)
        if any(not _HTTPS_ORIGIN.fullmatch(url) for url in (self.app_url, *self.cors_origins)):
            msg = "APP_URL and CORS_ORIGINS must look like https://example.com in production"
            raise ValueError(msg)
        if not self.cookie_secure:
            msg = "COOKIE_SECURE must stay on in production"
            raise ValueError(msg)
        if not self.smtp_host:
            msg = "SMTP_HOST is required in production, or password reset cannot work"
            raise ValueError(msg)
        return self


@lru_cache
def get_settings() -> Settings:
    if os.environ.get("ENV_FILE") and not Path(ENV_FILE).is_file():
        # Without this, a typing mistake would silently use other settings.
        msg = f"ENV_FILE is {ENV_FILE}, and that file does not exist here."
        raise FileNotFoundError(msg)
    return Settings()  # type: ignore[call-arg]  # values come from the environment
