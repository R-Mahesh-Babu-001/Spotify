import re

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from tests.conftest import ENV_EXAMPLE
from tests.sandbox import NAMES


def test_example_env_file_is_complete(settings: Settings) -> None:
    documented = {
        line.split("=", 1)[0].lower()
        for line in ENV_EXAMPLE.read_text(encoding="utf-8").splitlines()
        if line and not line.startswith("#")
    }
    tests = {name.lower() for name in NAMES}
    assert documented == set(Settings.model_fields) - {"allow_test_data"} | tests


PRODUCTION = {
    "environment": "production",
    "auth_secret": "a-real-secret-that-is-long-enough-1234",
    "s3_secret_key": "another-real-secret",
    "smtp_host": "smtp.example.com",
    "app_url": "https://music.example.com",
    "cors_origins": [],
}


def test_production_accepts_real_values(settings: Settings) -> None:
    assert Settings.model_validate(settings.model_dump() | PRODUCTION).environment == "production"


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"auth_secret": "local-only-replace-this-with-a-long-random-value"}, "AUTH_SECRET"),
        ({"s3_secret_key": "local-only"}, "S3_SECRET_KEY"),
        ({"cors_origins": ["*"]}, "Wildcard CORS"),
        ({"cors_origins": ["http://music.example.com"]}, "CORS_ORIGINS"),
        ({"cors_origins": ["https://music.example.com/"]}, "CORS_ORIGINS"),
        ({"app_url": "http://localhost:5173"}, "APP_URL"),
        ({"cookie_secure": False}, "COOKIE_SECURE"),
    ],
)
def test_production_rejects_unsafe_values(
    settings: Settings, change: dict[str, object], message: str
) -> None:
    with pytest.raises(ValidationError, match=message):
        Settings.model_validate(settings.model_dump() | PRODUCTION | change)


def test_email_is_optional_in_production(settings: Settings) -> None:
    values = settings.model_dump() | PRODUCTION
    assert Settings.model_validate(values).sends_email
    assert not Settings.model_validate(values | {"smtp_host": ""}).sends_email


@pytest.mark.parametrize(
    "pasted", ["{} ", "\n{}", '"{}"', "S3_SECRET_KEY={}", 'S3_SECRET_KEY="{}" ']
)
def test_pasted_values_are_cleaned(settings: Settings, pasted: str) -> None:
    values = settings.model_dump() | {"s3_secret_key": pasted.format("a/b+c=")}
    assert Settings.model_validate(values).s3_secret_key.get_secret_value() == "a/b+c="


def test_render_tells_the_app_its_address(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    address = "https://music.onrender.example"
    monkeypatch.setenv("RENDER_EXTERNAL_URL", address)
    values = settings.model_dump() | PRODUCTION
    del values["app_url"]
    assert Settings.model_validate(values).app_url == address


def test_migrations_may_not_use_the_pooler(settings: Settings) -> None:
    pooled = {"database_direct_url": settings.database_url}
    with pytest.raises(ValidationError, match="DATABASE_DIRECT_URL"):
        Settings.model_validate(settings.model_dump() | pooled)


def test_secrets_are_hidden_when_printed(settings: Settings) -> None:
    assert "local-only-replace" not in repr(settings)
    assert "PASSWORD@" not in repr(settings)


def test_test_data_never_reaches_a_real_bucket(settings: Settings) -> None:
    values = settings.model_dump() | {"allow_test_data": True}
    allowed = Settings.model_validate(values | {"s3_bucket": "lowtide-test"})
    assert allowed.allow_test_data
    for unsafe in ({"s3_bucket": "lowtide-production"}, {"environment": "production"}):
        with pytest.raises(ValidationError, match="ALLOW_TEST_DATA"):
            Settings.model_validate(values | unsafe)


def test_the_deployment_sets_a_storage_limit() -> None:
    """The default suits other storage. Neon includes less."""
    text = (ENV_EXAMPLE.parent / "render.yaml").read_text(encoding="utf-8")
    found = re.search(r'key: STORAGE_LIMIT_GB, value: "([\d.]+)"', text)
    assert found is not None
    assert float(found[1]) < 5
