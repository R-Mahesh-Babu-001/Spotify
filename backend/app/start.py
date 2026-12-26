"""Update the tables, then start the app: `python -m app.start`.

For servers without a separate step before a deploy, such as Render's free plan.
"""

import os
from pathlib import Path

import uvicorn
from alembic import command
from alembic.config import Config


def main() -> None:
    command.upgrade(Config(Path(__file__).resolve().parents[1] / "alembic.ini"), "head")
    uvicorn.run(
        "app.main:create_app",
        factory=True,
        host="0.0.0.0",  # noqa: S104 - in a container, the proxy comes from outside
        port=int(os.environ.get("PORT") or 8000),
        access_log=False,
    )


if __name__ == "__main__":
    main()
