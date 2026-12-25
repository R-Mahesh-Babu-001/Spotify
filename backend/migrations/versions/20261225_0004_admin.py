"""Admin: pictures, broadcasts, pinned songs, search misses and app settings."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "images",
        sa.Column("content_type", sa.String(length=40), nullable=False),
        sa.Column("source_bytes", sa.BigInteger(), nullable=False),
        sa.Column("stored_bytes", sa.BigInteger(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_images")),
    )
    op.create_table(
        "search_misses",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("term", sa.String(length=100), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("day", "term", name=op.f("pk_search_misses")),
    )
    op.create_table(
        "broadcasts",
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("image_key", sa.String(length=200), nullable=True),
        sa.Column(
            "audience",
            sa.Enum(
                "all",
                "active",
                "inactive",
                name="audience",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column("send_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_broadcasts_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_broadcasts")),
    )
    op.create_index(op.f("ix_broadcasts_send_at"), "broadcasts", ["send_at"], unique=False)
    op.create_table(
        "app_config",
        sa.Column("id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("app_name", sa.String(length=40), nullable=False),
        sa.Column("logo_key", sa.String(length=200), nullable=True),
        sa.Column("upload_max_mb", sa.Integer(), nullable=True),
        sa.Column("allow_signups", sa.Boolean(), nullable=False),
        sa.Column("maintenance_mode", sa.Boolean(), nullable=False),
        sa.Column("banner_title", sa.String(length=120), nullable=True),
        sa.Column("banner_image_key", sa.String(length=200), nullable=True),
        sa.Column("banner_playlist_id", sa.Uuid(), nullable=True),
        sa.CheckConstraint("id = 1", name=op.f("ck_app_config_one_row")),
        sa.ForeignKeyConstraint(
            ["banner_playlist_id"],
            ["playlists.id"],
            name=op.f("fk_app_config_banner_playlist_id_playlists"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_app_config")),
    )
    op.create_table(
        "home_pins",
        sa.Column("section_id", sa.Uuid(), nullable=False),
        sa.Column("song_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["section_id"],
            ["home_sections.id"],
            name=op.f("fk_home_pins_section_id_home_sections"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["song_id"], ["songs.id"], name=op.f("fk_home_pins_song_id_songs"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("section_id", "song_id", name=op.f("pk_home_pins")),
    )
    op.create_index(op.f("ix_home_pins_song_id"), "home_pins", ["song_id"], unique=False)
    op.add_column("notifications", sa.Column("broadcast_id", sa.Uuid(), nullable=True))
    op.create_index(
        op.f("ix_notifications_broadcast_id"), "notifications", ["broadcast_id"], unique=False
    )
    op.create_foreign_key(
        op.f("fk_notifications_broadcast_id_broadcasts"),
        "notifications",
        "broadcasts",
        ["broadcast_id"],
        ["id"],
        ondelete="CASCADE",
    )
    # Home would stay empty on a new database, because the demo seed never runs in production.
    op.execute(
        """
        INSERT INTO home_sections (id, kind, title, position, is_enabled)
        SELECT gen_random_uuid(), kind, title, position, true
        FROM (VALUES
            ('recently_played', 'Recently played', 0),
            ('made_for_you', 'Made for you', 1),
            ('trending', 'Trending now', 2),
            ('new_releases', 'New releases', 3)
        ) AS first (kind, title, position)
        WHERE NOT EXISTS (SELECT 1 FROM home_sections)
        """
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("fk_notifications_broadcast_id_broadcasts"), "notifications", type_="foreignkey"
    )
    op.drop_index(op.f("ix_notifications_broadcast_id"), table_name="notifications")
    op.drop_column("notifications", "broadcast_id")
    op.drop_index(op.f("ix_home_pins_song_id"), table_name="home_pins")
    op.drop_table("home_pins")
    op.drop_table("app_config")
    op.drop_index(op.f("ix_broadcasts_send_at"), table_name="broadcasts")
    op.drop_table("broadcasts")
    op.drop_table("search_misses")
    op.drop_table("images")
