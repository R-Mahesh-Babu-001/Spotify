from pathlib import Path

import pytest

from app import cli
from app.core.config import ENV_FILE, Settings
from tests.sandbox import NAMES, NotATestError, problems, read

LIVE = {
    "DATABASE_URL": "postgresql://u:p@ep-live-pooler.eu.aws.neon.tech/neondb",
    "DATABASE_DIRECT_URL": "postgresql://u:p@ep-live.eu.aws.neon.tech/neondb",
    "S3_BUCKET": "music-live",
    "S3_ACCESS_KEY": "live-key",
}
TEST = {
    "TEST_DATABASE_URL": "postgresql://u:p@ep-try.eu.aws.neon.tech/pytest",
    "TEST_APP_DATABASE_URL": "postgresql://u:p@ep-try-pooler.eu.aws.neon.tech/neondb",
    "TEST_APP_DATABASE_DIRECT_URL": "postgresql://u:p@ep-try.eu.aws.neon.tech/neondb",
    "TEST_S3_ENDPOINT_URL": "https://try.example",
    "TEST_S3_REGION": "eu",
    "TEST_S3_BUCKET": "music-test",
    "TEST_S3_ACCESS_KEY": "test-key",
    "TEST_S3_SECRET_KEY": "test-secret",
}


def test_there_is_one_settings_file() -> None:
    assert Path(cli.__file__).parents[1] / ".env" == ENV_FILE


def test_tests_cannot_read_the_live_settings() -> None:
    with pytest.raises(ValueError, match="database_url"):
        Settings()


def test_separate_values_are_accepted() -> None:
    assert problems(TEST, [LIVE]) == []


@pytest.mark.parametrize("name", NAMES)
def test_a_missing_value_stops_the_tests(name: str) -> None:
    assert problems(TEST | {name: ""}, [LIVE]) == [f"{name} is missing"]


@pytest.mark.parametrize(
    ("change", "reason"),
    [
        *(({name: LIVE[url]}, "live database server")
          for name in NAMES[:3] for url in ("DATABASE_URL", "DATABASE_DIRECT_URL")),
        # Another database on the live branch, and the same host written differently.
        ({"TEST_DATABASE_URL": "postgresql://x:y@EP-LIVE.eu.aws.neon.tech:5432/pytest"}, "live"),
        ({"TEST_DATABASE_URL": TEST["TEST_APP_DATABASE_DIRECT_URL"]}, "is erased by pytest"),
        ({"TEST_DATABASE_URL": "nonsense"}, "not a database address"),
        ({"TEST_S3_BUCKET": "music-live"}, "is the live one"),
        ({"TEST_S3_BUCKET": "music"}, "no test in its name"),
        ({"TEST_S3_ACCESS_KEY": "live-key"}, "is the live one"),
    ],
)  # fmt: skip
def test_live_values_stop_the_tests(change: dict[str, str], reason: str) -> None:
    assert any(reason in problem for problem in problems(TEST | change, [LIVE]))


def test_unknown_live_values_stop_the_tests(tmp_path: Path) -> None:
    file = tmp_path / ".env"
    file.write_text("\n".join(f"{name}={value}" for name, value in TEST.items()))
    with pytest.raises(NotATestError, match="nothing can be compared"):
        read(file)


@pytest.mark.integration
@pytest.mark.usefixtures("live_app")
async def test_contents_counts_rows_and_files(
    live_settings: Settings, capsys: pytest.CaptureFixture[str]
) -> None:
    await cli.contents(live_settings)
    lines = [line.split() for line in capsys.readouterr().out.splitlines()]
    assert ["0", "songs"] in lines
    assert ["0", "users"] in lines
    assert lines[-1][1:3] == ["files", "in"]
