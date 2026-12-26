"""Dues: what each member owes, and the payments recorded against it.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-23

Money is stored as whole cents. Nothing here is ever edited or deleted by the application: a
mistake is a reversal record. Downgrading drops the tables, so while any exists it refuses to
run unless ALLOW_DUES_DROP=yes is set (a test database only). Running it on UAT or production
needs the owner's go-ahead.
"""

import os

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"
CHARGES = "('registration', 'superfund', 'dues')"

KEEP_HISTORY_FUNCTION = """
CREATE FUNCTION app.dues_keep_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    decided text[] := ARRAY['status', 'decided_by', 'decided_at', 'decision_reason'];
BEGIN
    IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'dues_payments' THEN
        IF OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected')
            AND (to_jsonb(NEW) - decided) = (to_jsonb(OLD) - decided) THEN
            RETURN NEW;
        END IF;
    END IF;
    RAISE EXCEPTION 'Dues records are never changed or deleted' USING ERRCODE = '42501';
END
$$
"""


def upgrade() -> None:
    op.create_table(
        "dues_obligations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("member_id", sa.Uuid(), nullable=False),
        sa.Column("charge", sa.String(20), nullable=False),
        # The dues year, for the "dues" charge only.
        sa.Column("year", sa.SmallInteger(), nullable=True),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(f"charge IN {CHARGES}", name=op.f("ck_dues_obligations_charge")),
        sa.CheckConstraint("amount_cents > 0", name=op.f("ck_dues_obligations_amount_positive")),
        sa.CheckConstraint(
            "(charge = 'dues') = (year IS NOT NULL)", name=op.f("ck_dues_obligations_year_for_dues")
        ),
        sa.ForeignKeyConstraint(
            ["member_id"],
            [f"{SCHEMA}.members.id"],
            name=op.f("fk_dues_obligations_member_id_members"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_dues_obligations")),
        schema=SCHEMA,
    )
    # One of each charge for a member, and one dues obligation for each year.
    op.create_index(
        "uq_dues_obligations_member_charge_year",
        "dues_obligations",
        ["member_id", "charge", sa.text("COALESCE(year, 0)")],
        unique=True,
        schema=SCHEMA,
    )
    op.create_table(
        "dues_payments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("member_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        # Set only on a reversal: the payment it takes back.
        sa.Column("reverses_id", sa.Uuid(), nullable=True),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("received_on", sa.Date(), nullable=False),
        sa.Column("method", sa.String(20), nullable=True),
        sa.Column("reference", sa.String(60), nullable=True),
        # Why a reversal was asked for. For officers only: never in the audit log.
        sa.Column("reason", sa.String(500), nullable=True),
        # Why an officer rejected a payment or reversal, kept apart so it never overwrites `reason`.
        sa.Column("decision_reason", sa.String(500), nullable=True),
        # True for the payment taken in the approval step, which counts at once (owner decision).
        sa.Column("at_approval", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("decided_by", sa.Uuid(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("kind IN ('payment', 'reversal')", name=op.f("ck_dues_payments_kind")),
        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'rejected')", name=op.f("ck_dues_payments_status")
        ),
        sa.CheckConstraint(
            "(kind = 'reversal') = (reverses_id IS NOT NULL)",
            name=op.f("ck_dues_payments_reverses_for_reversals"),
        ),
        sa.CheckConstraint(
            "kind = 'reversal' OR method IS NOT NULL",
            name=op.f("ck_dues_payments_method_for_payments"),
        ),
        # An approval is a second pair of eyes: only the step taken with the application's
        # approval (owner decision) is decided by the person who entered it.
        sa.CheckConstraint(
            "status <> 'approved' OR at_approval OR decided_by IS NULL OR decided_by <> created_by",
            name=op.f("ck_dues_payments_approver_not_creator"),
        ),
        sa.CheckConstraint(
            "method IS NULL OR method IN ('cash', 'check', 'zelle', 'bank_transfer', 'other')",
            name=op.f("ck_dues_payments_method"),
        ),
        sa.ForeignKeyConstraint(
            ["member_id"], [f"{SCHEMA}.members.id"], name=op.f("fk_dues_payments_member_id_members")
        ),
        sa.ForeignKeyConstraint(
            ["reverses_id"],
            [f"{SCHEMA}.dues_payments.id"],
            name=op.f("fk_dues_payments_reverses_id_dues_payments"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_dues_payments")),
        schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_dues_payments_member_id"), "dues_payments", ["member_id"], schema=SCHEMA
    )
    op.create_index(op.f("ix_app_dues_payments_status"), "dues_payments", ["status"], schema=SCHEMA)
    # A payment is taken back at most once (a rejected attempt does not count).
    op.create_index(
        "uq_dues_payments_one_live_reversal",
        "dues_payments",
        ["reverses_id"],
        unique=True,
        schema=SCHEMA,
        postgresql_where=sa.text("kind = 'reversal' AND status IN ('pending', 'approved')"),
    )
    op.create_table(
        "dues_payment_lines",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("payment_id", sa.Uuid(), nullable=False),
        sa.Column("charge", sa.String(20), nullable=False),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.CheckConstraint(f"charge IN {CHARGES}", name=op.f("ck_dues_payment_lines_charge")),
        sa.CheckConstraint("amount_cents > 0", name=op.f("ck_dues_payment_lines_amount_positive")),
        sa.ForeignKeyConstraint(
            ["payment_id"],
            [f"{SCHEMA}.dues_payments.id"],
            name=op.f("fk_dues_payment_lines_payment_id_dues_payments"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_dues_payment_lines")),
        sa.UniqueConstraint(
            "payment_id", "charge", name=op.f("uq_dues_payment_lines_payment_id_charge")
        ),
        schema=SCHEMA,
    )
    # History is kept by the database too, whatever the application does: records are never
    # deleted, obligations and lines are never changed, and a payment changes only once, from
    # pending to decided.
    op.execute(KEEP_HISTORY_FUNCTION)
    for table in ("dues_obligations", "dues_payments", "dues_payment_lines"):
        op.execute(
            f"CREATE TRIGGER {table}_keep_history BEFORE UPDATE OR DELETE ON app.{table}"
            " FOR EACH ROW EXECUTE FUNCTION app.dues_keep_history()"
        )
        op.execute(
            f"CREATE TRIGGER {table}_no_truncate BEFORE TRUNCATE ON app.{table}"
            " FOR EACH STATEMENT EXECUTE FUNCTION app.dues_keep_history()"
        )


def downgrade() -> None:
    held = (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT (SELECT count(*) FROM app.dues_payments)"
                " + (SELECT count(*) FROM app.dues_obligations)"
            )
        )
        .scalar()
    )
    if held and os.environ.get("ALLOW_DUES_DROP") != "yes":
        raise RuntimeError(
            "Downgrading 0014 deletes every dues record. "
            "Set ALLOW_DUES_DROP=yes on a test database to continue."
        )
    op.drop_table("dues_payment_lines", schema=SCHEMA)
    op.drop_table("dues_payments", schema=SCHEMA)
    op.drop_table("dues_obligations", schema=SCHEMA)
    op.execute("DROP FUNCTION app.dues_keep_history()")
