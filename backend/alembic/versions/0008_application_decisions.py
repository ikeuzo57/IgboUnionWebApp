"""Who decided a membership application, when, and why.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-19

Downgrading drops the columns, so the stored rejection notes are lost. The audit log still
records who approved or rejected what.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"
TABLE = "new_membership"


def upgrade() -> None:
    op.add_column(
        TABLE, sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True), schema=SCHEMA
    )
    op.add_column(TABLE, sa.Column("decided_by", sa.Uuid(), nullable=True), schema=SCHEMA)
    op.add_column(TABLE, sa.Column("decision_note", sa.String(500), nullable=True), schema=SCHEMA)


def downgrade() -> None:
    op.drop_column(TABLE, "decision_note", schema=SCHEMA)
    op.drop_column(TABLE, "decided_by", schema=SCHEMA)
    op.drop_column(TABLE, "decided_at", schema=SCHEMA)
