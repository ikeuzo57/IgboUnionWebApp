"""A sponsor can point at a logo from the image library.

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-28

sponsors.logo_asset_id names the logo (IMG-003b). The old sponsors.logo_path stays, so logos
chosen before the image library keep showing until someone picks a new one for that sponsor. The
pointer has no cascade, so a logo a sponsor uses cannot be deleted.

Downgrading drops the column, which forgets which logo each sponsor used; the pictures
themselves stay. Running it on UAT or production needs the owner's go-ahead.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0020"
down_revision: str | None = "0019"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"


def upgrade() -> None:
    op.add_column("sponsors", sa.Column("logo_asset_id", sa.Uuid(), nullable=True), schema=SCHEMA)
    op.create_foreign_key(
        op.f("fk_sponsors_logo_asset_id_media_assets"),
        "sponsors",
        "media_assets",
        ["logo_asset_id"],
        ["id"],
        source_schema=SCHEMA,
        referent_schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_sponsors_logo_asset_id"), "sponsors", ["logo_asset_id"], schema=SCHEMA
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_app_sponsors_logo_asset_id"), table_name="sponsors", schema=SCHEMA)
    op.drop_constraint(
        op.f("fk_sponsors_logo_asset_id_media_assets"),
        "sponsors",
        schema=SCHEMA,
        type_="foreignkey",
    )
    op.drop_column("sponsors", "logo_asset_id", schema=SCHEMA)
