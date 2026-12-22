"""A permission to read the Contact messages, held by the Secretary, President and Vice President.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-21

Downgrading removes the permission and every grant of it. Messages are untouched.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"
PERMISSION = "messages.manage"
DESCRIPTION = "Read, archive and restore the messages sent through the Contact page."
ROLES = ("SECRETARY", "EXECUTIVE")

permissions = sa.table("permissions", sa.column("name"), sa.column("description"), schema=SCHEMA)
role_permissions = sa.table(
    "role_permissions", sa.column("role"), sa.column("permission"), schema=SCHEMA
)


def upgrade() -> None:
    op.bulk_insert(permissions, [{"name": PERMISSION, "description": DESCRIPTION}])
    op.bulk_insert(role_permissions, [{"role": role, "permission": PERMISSION} for role in ROLES])


def downgrade() -> None:
    op.execute(role_permissions.delete().where(role_permissions.c.permission == PERMISSION))
    op.execute(permissions.delete().where(permissions.c.name == PERMISSION))
