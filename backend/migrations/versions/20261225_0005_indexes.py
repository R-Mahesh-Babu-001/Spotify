"""Indexes for analytics by date, and for deleting visits without reading every play."""

from collections.abc import Sequence

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_app_sessions_started", "app_sessions", ["started_at"])
    op.create_index("ix_play_events_app_session", "play_events", ["app_session_id"])


def downgrade() -> None:
    op.drop_index("ix_play_events_app_session", table_name="play_events")
    op.drop_index("ix_app_sessions_started", table_name="app_sessions")
