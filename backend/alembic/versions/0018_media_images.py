"""The image module: purpose, status, focal point and sizes for stored pictures.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-27

media_assets keeps its rows and gains what the image module needs (what the picture is for, who
sent it, its state, a decorative flag, a focal point). media_variants holds each size made from a
picture. media_upload_keys remembers a retry key, so a repeated upload never makes two copies.
Existing pictures (events, sponsors, gallery) are untouched: they have no purpose, so the image
module never reads, changes or removes them.

Downgrading drops the new tables and columns, so while any picture made by the image module exists
it refuses to run unless ALLOW_MEDIA_DROP=yes is set (a test database only). Running it on UAT or
production needs the owner's go-ahead.
"""

import os

import sqlalchemy as sa
from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"
PURPOSES = "('hero', 'event', 'gallery', 'board', 'avatar', 'sponsor')"
RELATIVE_KEY = "{col} ~ '^[a-z0-9][a-z0-9_./-]*$' AND {col} !~ '[.][.]'"


def upgrade() -> None:
    columns = [
        sa.Column("purpose", sa.String(10), nullable=True),
        sa.Column("status", sa.String(10), server_default="ready", nullable=False),
        sa.Column("checksum", sa.String(64), nullable=True),
        sa.Column("uploaded_by", sa.Uuid(), nullable=True),
        sa.Column("owner_member_id", sa.Uuid(), nullable=True),
        sa.Column("decorative", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("focal_x", sa.Float(), nullable=True),
        sa.Column("focal_y", sa.Float(), nullable=True),
        # When nothing used it any more (a replaced picture). The 30 days before clean-up count from
        # here, or from the upload when it was never used.
        sa.Column("released_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    ]
    for column in columns:
        op.add_column("media_assets", column, schema=SCHEMA)
    op.create_foreign_key(
        op.f("fk_media_assets_owner_member_id_members"),
        "media_assets",
        "members",
        ["owner_member_id"],
        ["id"],
        source_schema=SCHEMA,
        referent_schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_media_assets_owner_member_id"),
        "media_assets",
        ["owner_member_id"],
        schema=SCHEMA,
    )
    checks = {
        "purpose": f"purpose IS NULL OR purpose IN {PURPOSES}",
        "status": "status IN ('pending', 'ready', 'failed', 'archived')",
        # A member's own photo names the member; nothing else does.
        "owner_only_for_avatar": (
            "purpose IS NULL OR (purpose = 'avatar') = (owner_member_id IS NOT NULL)"
        ),
        "focal_point": (
            "(focal_x IS NULL) = (focal_y IS NULL)"
            " AND (focal_x IS NULL OR (focal_x BETWEEN 0 AND 1 AND focal_y BETWEEN 0 AND 1))"
        ),
        "decorative_has_no_alt": "NOT decorative OR alt_text IS NULL",
    }
    for name, condition in checks.items():
        op.create_check_constraint(
            op.f(f"ck_media_assets_{name}"), "media_assets", condition, schema=SCHEMA
        )
    op.create_table(
        "media_variants",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("asset_id", sa.Uuid(), nullable=False),
        sa.Column("format", sa.String(10), server_default="webp", nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("bytes", sa.Integer(), nullable=False),
        sa.Column("private_key", sa.String(200), nullable=False),
        # Set only when the owning module publishes this size (IMG-003).
        sa.Column("public_key", sa.String(200), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("format IN ('webp')", name=op.f("ck_media_variants_format")),
        sa.CheckConstraint(
            "width > 0 AND height > 0 AND bytes > 0", name=op.f("ck_media_variants_size_positive")
        ),
        sa.CheckConstraint(
            RELATIVE_KEY.format(col="private_key"),
            name=op.f("ck_media_variants_private_key_relative"),
        ),
        sa.CheckConstraint(
            "public_key IS NULL OR (" + RELATIVE_KEY.format(col="public_key") + ")",
            name=op.f("ck_media_variants_public_key_relative"),
        ),
        sa.ForeignKeyConstraint(
            ["asset_id"],
            [f"{SCHEMA}.media_assets.id"],
            name=op.f("fk_media_variants_asset_id_media_assets"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_media_variants")),
        sa.UniqueConstraint("private_key", name=op.f("uq_media_variants_private_key")),
        sa.UniqueConstraint(
            "asset_id", "format", "width", name=op.f("uq_media_variants_asset_id_format_width")
        ),
        schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_media_variants_asset_id"), "media_variants", ["asset_id"], schema=SCHEMA
    )
    op.create_table(
        "media_upload_keys",
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("operation", sa.String(20), nullable=False),
        sa.Column("key", sa.String(64), nullable=False),
        # What the first request was (the picture and what was said about it). A retry with the
        # same key must match it.
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("asset_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["asset_id"],
            [f"{SCHEMA}.media_assets.id"],
            name=op.f("fk_media_upload_keys_asset_id_media_assets"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("actor_id", "operation", "key", name=op.f("pk_media_upload_keys")),
        schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_media_upload_keys_created_at"),
        "media_upload_keys",
        ["created_at"],
        schema=SCHEMA,
    )


def downgrade() -> None:
    held = (
        op.get_bind()
        .execute(sa.text("SELECT count(*) FROM app.media_assets WHERE purpose IS NOT NULL"))
        .scalar()
    )
    if held and os.environ.get("ALLOW_MEDIA_DROP") != "yes":
        raise RuntimeError(
            "Downgrading 0018 deletes every picture made by the image module. "
            "Set ALLOW_MEDIA_DROP=yes on a test database to continue."
        )
    op.drop_table("media_upload_keys", schema=SCHEMA)
    op.drop_table("media_variants", schema=SCHEMA)
    op.execute("DELETE FROM app.media_assets WHERE purpose IS NOT NULL")
    for name in (
        "decorative_has_no_alt",
        "focal_point",
        "owner_only_for_avatar",
        "status",
        "purpose",
    ):
        op.drop_constraint(
            op.f(f"ck_media_assets_{name}"), "media_assets", schema=SCHEMA, type_="check"
        )
    op.drop_index(
        op.f("ix_app_media_assets_owner_member_id"), table_name="media_assets", schema=SCHEMA
    )
    op.drop_constraint(
        op.f("fk_media_assets_owner_member_id_members"),
        "media_assets",
        schema=SCHEMA,
        type_="foreignkey",
    )
    for column in (
        "updated_at",
        "archived_at",
        "released_at",
        "focal_y",
        "focal_x",
        "decorative",
        "owner_member_id",
        "uploaded_by",
        "checksum",
        "status",
        "purpose",
    ):
        op.drop_column("media_assets", column, schema=SCHEMA)
