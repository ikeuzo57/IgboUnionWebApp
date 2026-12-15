"""Messages from the public Contact form.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-13

Downgrading drops the table and every stored message.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"


def upgrade() -> None:
    op.create_table(
        "contact_messages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("subject", sa.String(150), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("status", sa.String(20), server_default="new", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('new', 'read', 'archived')", name=op.f("ck_contact_messages_status")
        ),
        sa.PrimaryKeyConstraint("id", name="pk_contact_messages"),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_app_contact_messages_email_app_contact_messages_created_at",
        "contact_messages",
        ["email", "created_at"],
        schema=SCHEMA,
    )
    op.create_index(
        "ix_app_contact_messages_created_at", "contact_messages", ["created_at"], schema=SCHEMA
    )


def downgrade() -> None:
    op.drop_table("contact_messages", schema=SCHEMA)
