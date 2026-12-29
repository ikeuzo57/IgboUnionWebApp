"""An event can point at a picture from the image library.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-28

events.image_asset_id names the picture (IMG-003). The old events.image_path stays, so pictures
chosen before the image library keep showing until someone picks a new one for that event. The
pointer has no cascade, so a picture an event uses cannot be deleted.

Downgrading drops the column, which forgets which picture each event used; the pictures
themselves stay. Running it on UAT or production needs the owner's go-ahead.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"


def upgrade() -> None:
    op.add_column("events", sa.Column("image_asset_id", sa.Uuid(), nullable=True), schema=SCHEMA)
    op.create_foreign_key(
        op.f("fk_events_image_asset_id_media_assets"),
        "events",
        "media_assets",
        ["image_asset_id"],
        ["id"],
        source_schema=SCHEMA,
        referent_schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_events_image_asset_id"), "events", ["image_asset_id"], schema=SCHEMA
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_app_events_image_asset_id"), table_name="events", schema=SCHEMA)
    op.drop_constraint(
        op.f("fk_events_image_asset_id_media_assets"),
        "events",
        schema=SCHEMA,
        type_="foreignkey",
    )
    op.drop_column("events", "image_asset_id", schema=SCHEMA)
