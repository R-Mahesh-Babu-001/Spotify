"""Application settings, read from environment variables."""

from functools import lru_cache
from typing import Literal, Self

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

LOCAL_SECRET_MARKER = "local-only"  # noqa: S105 - a marker, not a credential


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    cors_origins: list[str] = Field(default_factory=list)

    postgres_host: str
    postgres_port: int = 5432
    postgres_user: str
    postgres_password: SecretStr
    postgres_db: str

    redis_url: str

    s3_endpoint_url: str
    s3_public_endpoint_url: str
    s3_region: str = "us-east-1"
    s3_bucket: str
    s3_access_key: str
    s3_secret_key: SecretStr
    s3_cors_origins: list[str]

    @property
    def database_url(self) -> URL:
        return URL.create(
            "postgresql+asyncpg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )

    @model_validator(mode="after")
    def reject_unsafe_production_values(self) -> Self:
        if self.environment != "production":
            return self
        for name in ("postgres_password", "s3_secret_key"):
            if LOCAL_SECRET_MARKER in getattr(self, name).get_secret_value():
                msg = f"{name.upper()} still has its local development value"
                raise ValueError(msg)
        if "*" in self.cors_origins or "*" in self.s3_cors_origins:
            msg = "Wildcard CORS origins are not allowed in production"
            raise ValueError(msg)
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]  # values come from the environment
