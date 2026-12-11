"""Events, their categories and the links between them.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-11

Downgrading drops these tables and everything in them.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"

CATEGORIES = [
    ("cultural", "Cultural Events"),
    ("educational", "Educational Programs"),
    ("youth-leadership", "Youth & Leadership"),
    ("community-service", "Community Service"),
    ("business-networking", "Business & Networking"),
    ("social-family", "Social & Family"),
    ("virtual", "Virtual Events"),
]


def upgrade() -> None:
    categories = op.create_table(
        "event_categories",
        sa.Column("id", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("code", sa.String(50), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_event_categories"),
        sa.UniqueConstraint("code", name="uq_event_categories_code"),
        schema=SCHEMA,
    )
    op.bulk_insert(
        categories,
        [
            {"code": code, "name": name, "sort_order": order}
            for order, (code, name) in enumerate(CATEGORIES, start=1)
        ],
    )

    op.create_table(
        "events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("location", sa.String(200), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("image_path", sa.String(500), nullable=True),
        sa.Column("status", sa.String(20), server_default="draft", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'published', 'cancelled', 'completed')",
            name=op.f("ck_events_status"),
        ),
        sa.CheckConstraint("ends_at >= starts_at", name=op.f("ck_events_ends_after_start")),
        sa.PrimaryKeyConstraint("id", name="pk_events"),
        schema=SCHEMA,
    )
    op.create_index("ix_app_events_starts_at", "events", ["starts_at"], schema=SCHEMA)

    op.create_table(
        "event_category_links",
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("category_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["event_id"],
            [f"{SCHEMA}.events.id"],
            name="fk_event_category_links_event_id_events",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["category_id"],
            [f"{SCHEMA}.event_categories.id"],
            name="fk_event_category_links_category_id_event_categories",
        ),
        sa.PrimaryKeyConstraint("event_id", "category_id", name="pk_event_category_links"),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_app_event_category_links_category_id",
        "event_category_links",
        ["category_id"],
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("event_category_links", schema=SCHEMA)
    op.drop_table("events", schema=SCHEMA)
    op.drop_table("event_categories", schema=SCHEMA)
