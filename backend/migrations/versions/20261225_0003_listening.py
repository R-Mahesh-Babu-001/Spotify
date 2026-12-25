"""Counted plays and active time in the app."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "play_events",
        sa.Column("counted", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.execute(
        "UPDATE play_events SET counted = true FROM songs WHERE songs.id = play_events.song_id "
        "AND played_ms >= least(30000, coalesce(songs.duration_ms, 60000) / 2)"
    )
    op.add_column(
        "app_sessions", sa.Column("active_ms", sa.Integer(), server_default="0", nullable=False)
    )
    op.create_check_constraint("active_ms_positive", "app_sessions", "active_ms >= 0")


def downgrade() -> None:
    op.drop_constraint("active_ms_positive", "app_sessions", type_="check")
    op.drop_column("app_sessions", "active_ms")
    op.drop_column("play_events", "counted")
