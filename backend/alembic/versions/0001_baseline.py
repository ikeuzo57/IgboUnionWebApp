"""Baseline: the app schema, with no tables.

Revision ID: 0001
Revises:
Create Date: 2026-12-10

env.py creates the schema, because Alembic's version table lives in it. For the
same reason a downgrade to base keeps the schema.
"""

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
