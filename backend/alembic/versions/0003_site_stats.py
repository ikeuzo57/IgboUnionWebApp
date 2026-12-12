"""Public Home page counts that have no owning module yet.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-11

Downgrading drops the table and everything in it.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"


def upgrade() -> None:
    op.create_table(
        "site_stats",
        sa.Column("key", sa.String(30), nullable=False),
        sa.Column("value", sa.Integer(), nullable=False),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "key IN ('members', 'newsletters', 'programs', 'sponsors')",
            name=op.f("ck_site_stats_key"),
        ),
        sa.CheckConstraint("value >= 0", name=op.f("ck_site_stats_value_not_negative")),
        sa.PrimaryKeyConstraint("key", name="pk_site_stats"),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("site_stats", schema=SCHEMA)
