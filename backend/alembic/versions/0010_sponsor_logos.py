"""A logo for each sponsor.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-21

Downgrading drops the column; the files stay in storage but nothing points at them.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"


def upgrade() -> None:
    op.add_column("sponsors", sa.Column("logo_path", sa.String(200), nullable=True), schema=SCHEMA)


def downgrade() -> None:
    op.drop_column("sponsors", "logo_path", schema=SCHEMA)
