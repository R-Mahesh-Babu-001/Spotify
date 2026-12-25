import pytest

from app import cli
from app.core import config
from app.core.config import Settings


def test_a_missing_settings_file_is_not_ignored(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENV_FILE", ".env.typo")
    monkeypatch.setattr(config, "ENV_FILE", ".env.typo")
    config.get_settings.cache_clear()
    with pytest.raises(FileNotFoundError, match="does not exist"):
        config.get_settings()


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
