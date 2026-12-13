"""Media assets, photo albums and their photos.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-13

Downgrading drops these tables and everything in them.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"


def upgrade() -> None:
    op.create_table(
        "media_assets",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("storage_key", sa.String(200), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("alt_text", sa.String(300), nullable=True),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "storage_key ~ '^[a-z0-9][a-z0-9_./-]*$' AND storage_key !~ '[.][.]'",
            name=op.f("ck_media_assets_storage_key_relative"),
        ),
        sa.CheckConstraint(
            "mime_type ~ '^[a-z]+/[a-z0-9.+-]+$'", name=op.f("ck_media_assets_mime_type_format")
        ),
        sa.CheckConstraint("size_bytes >= 0", name=op.f("ck_media_assets_size_not_negative")),
        sa.PrimaryKeyConstraint("id", name="pk_media_assets"),
        sa.UniqueConstraint("storage_key", name="uq_media_assets_storage_key"),
        schema=SCHEMA,
    )

    op.create_table(
        "galleries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("category", sa.String(30), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=True),
        sa.Column("status", sa.String(20), server_default="draft", nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "category IN ('events', 'cultural', 'community-service', 'youth', 'meetings')",
            name=op.f("ck_galleries_category"),
        ),
        sa.CheckConstraint("status IN ('draft', 'published')", name=op.f("ck_galleries_status")),
        sa.CheckConstraint(
            "status <> 'published' OR published_at IS NOT NULL",
            name=op.f("ck_galleries_published_has_date"),
        ),
        sa.ForeignKeyConstraint(
            ["event_id"],
            [f"{SCHEMA}.events.id"],
            name="fk_galleries_event_id_events",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_galleries"),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_app_galleries_category_app_galleries_published_at",
        "galleries",
        ["category", "published_at"],
        schema=SCHEMA,
    )

    op.create_table(
        "gallery_items",
        sa.Column("gallery_id", sa.Uuid(), nullable=False),
        sa.Column("media_asset_id", sa.Uuid(), nullable=False),
        sa.Column("caption", sa.String(300), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["gallery_id"],
            [f"{SCHEMA}.galleries.id"],
            name="fk_gallery_items_gallery_id_galleries",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["media_asset_id"],
            [f"{SCHEMA}.media_assets.id"],
            name="fk_gallery_items_media_asset_id_media_assets",
        ),
        sa.PrimaryKeyConstraint("gallery_id", "media_asset_id", name="pk_gallery_items"),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_app_gallery_items_media_asset_id", "gallery_items", ["media_asset_id"], schema=SCHEMA
    )


def downgrade() -> None:
    op.drop_table("gallery_items", schema=SCHEMA)
    op.drop_table("galleries", schema=SCHEMA)
    op.drop_table("media_assets", schema=SCHEMA)
