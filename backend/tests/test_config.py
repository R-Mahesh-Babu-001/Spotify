import pytest
from pydantic import ValidationError

from app.core.config import Settings
from tests.conftest import ENV_EXAMPLE


def test_example_env_file_is_complete(settings: Settings) -> None:
    documented = {
        line.split("=", 1)[0].lower()
        for line in ENV_EXAMPLE.read_text(encoding="utf-8").splitlines()
        if line and not line.startswith("#")
    }
    assert documented == set(Settings.model_fields)
    assert settings.database_url.drivername == "postgresql+asyncpg"


def test_production_rejects_local_secrets() -> None:
    with pytest.raises(ValidationError, match="local development value"):
        Settings(_env_file=ENV_EXAMPLE, environment="production")  # type: ignore[call-arg]


def test_production_rejects_wildcard_cors(settings: Settings) -> None:
    values = settings.model_dump() | {
        "environment": "production",
        "postgres_password": "a-real-secret",
        "s3_secret_key": "another-real-secret",
        "cors_origins": ["*"],
    }
    with pytest.raises(ValidationError, match="Wildcard CORS"):
        Settings.model_validate(values)


def test_secrets_are_hidden_when_printed(settings: Settings) -> None:
    assert "local-only" not in repr(settings)
