"""Featured businesses and sponsors.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-19

Downgrading drops the table and every sponsor in it.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"


def upgrade() -> None:
    op.create_table(
        "sponsors",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("tagline", sa.String(150), nullable=True),
        sa.Column("website_url", sa.String(300), nullable=True),
        sa.Column("is_published", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default="100", nullable=False),
        sa.Column("starts_on", sa.Date(), nullable=True),
        sa.Column("ends_on", sa.Date(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on",
            name=op.f("ck_sponsors_ends_after_start"),
        ),
        sa.CheckConstraint(
            "website_url IS NULL OR website_url LIKE 'https://%'",
            name=op.f("ck_sponsors_website_is_https"),
        ),
        sa.PrimaryKeyConstraint("id", name="pk_sponsors"),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("sponsors", schema=SCHEMA)
