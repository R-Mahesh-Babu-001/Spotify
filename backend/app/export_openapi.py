"""Write the API schema used to generate frontend types: `python -m app.export_openapi`."""

import json
from pathlib import Path

from app.core.config import Settings
from app.main import create_app

OUTPUT = Path(__file__).resolve().parent.parent / "openapi.json"


def build_schema() -> str:
    env_file = Path(__file__).resolve().parent.parent / "settings.example"
    app = create_app(Settings(_env_file=env_file))  # type: ignore[call-arg]
    return json.dumps(app.openapi(), indent=2) + "\n"


if __name__ == "__main__":
    OUTPUT.write_text(build_schema(), encoding="utf-8", newline="\n")
