"""A small copy of each gallery photo, for the grid.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-26

Downgrading drops the column; the small files stay in storage but nothing points at them.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"


def upgrade() -> None:
    op.add_column(
        "media_assets", sa.Column("thumb_key", sa.String(200), nullable=True), schema=SCHEMA
    )
    op.create_check_constraint(
        op.f("ck_media_assets_thumb_key_relative"),
        "media_assets",
        "thumb_key IS NULL OR (thumb_key ~ '^[a-z0-9][a-z0-9_./-]*$' AND thumb_key !~ '[.][.]')",
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_media_assets_thumb_key_relative"), "media_assets", schema=SCHEMA, type_="check"
    )
    op.drop_column("media_assets", "thumb_key", schema=SCHEMA)
