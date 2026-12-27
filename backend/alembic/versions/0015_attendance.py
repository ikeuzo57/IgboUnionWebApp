"""Attendance: meetings, who came, and the history of every correction.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-26

Records are never deleted. A saved status changes only through a correction, which writes a
row to attendance_adjustments. The database refuses every other change to these tables. Downgrading
drops them, so while any exists it refuses to run unless ALLOW_ATTENDANCE_DROP=yes is set (a test
database only). Running it on UAT or production needs the owner's go-ahead.
"""

import os

import sqlalchemy as sa
from alembic import op

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | None = None
depends_on: str | None = None

SCHEMA = "app"
STATUSES = "('present', 'absent', 'excused')"

KEEP_HISTORY_FUNCTION = """
CREATE FUNCTION app.attendance_keep_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    -- A saved status changes in one way only: by a row in attendance_adjustments, whose own
    -- trigger makes the change. Nothing else about a record changes.
    IF TG_OP = 'UPDATE' THEN
        IF TG_TABLE_NAME = 'attendance_records' THEN
            IF pg_trigger_depth() > 1
                AND (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status') THEN
                RETURN NEW;
            END IF;
        ELSIF TG_TABLE_NAME = 'meetings' THEN
            -- A meeting can be edited or cancelled only while it is scheduled and nobody is
            -- marked at it.
            IF OLD.status = 'scheduled'
                AND NEW.id = OLD.id AND NEW.created_by = OLD.created_by
                AND NEW.created_at = OLD.created_at
                AND NOT EXISTS (SELECT 1 FROM app.attendance_records WHERE meeting_id = OLD.id) THEN
                RETURN NEW;
            END IF;
        END IF;
    END IF;
    RAISE EXCEPTION 'Attendance records are never changed or deleted' USING ERRCODE = '42501';
END
$$
"""

APPLY_ADJUSTMENT_FUNCTION = """
CREATE FUNCTION app.attendance_apply_adjustment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE app.attendance_records SET status = NEW.new_status
    WHERE id = NEW.record_id AND status = NEW.old_status;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'The adjustment does not match the saved status' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$
"""


def upgrade() -> None:
    op.create_table(
        "meetings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("place", sa.String(120), nullable=False),
        sa.Column("status", sa.String(10), server_default="scheduled", nullable=False),
        # Why a meeting was cancelled. For officers only: never in the audit log.
        sa.Column("cancel_reason", sa.String(500), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("status IN ('scheduled', 'cancelled')", name=op.f("ck_meetings_status")),
        sa.CheckConstraint(
            "(status = 'cancelled') = (cancel_reason IS NOT NULL)",
            name=op.f("ck_meetings_cancel_reason_with_status"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_meetings")),
        schema=SCHEMA,
    )
    op.create_index(op.f("ix_app_meetings_starts_at"), "meetings", ["starts_at"], schema=SCHEMA)
    op.create_table(
        "attendance_records",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column("member_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("recorded_by", sa.Uuid(), nullable=False),
        sa.Column(
            "recorded_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(f"status IN {STATUSES}", name=op.f("ck_attendance_records_status")),
        sa.ForeignKeyConstraint(
            ["meeting_id"],
            [f"{SCHEMA}.meetings.id"],
            name=op.f("fk_attendance_records_meeting_id_meetings"),
        ),
        sa.ForeignKeyConstraint(
            ["member_id"],
            [f"{SCHEMA}.members.id"],
            name=op.f("fk_attendance_records_member_id_members"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_attendance_records")),
        sa.UniqueConstraint(
            "meeting_id", "member_id", name=op.f("uq_attendance_records_meeting_id_member_id")
        ),
        schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_attendance_records_member_id"),
        "attendance_records",
        ["member_id"],
        schema=SCHEMA,
    )
    op.create_table(
        "attendance_adjustments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("record_id", sa.Uuid(), nullable=False),
        sa.Column("old_status", sa.String(10), nullable=False),
        sa.Column("new_status", sa.String(10), nullable=False),
        # Why it was corrected. For officers only: never in the audit log.
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("changed_by", sa.Uuid(), nullable=False),
        sa.Column(
            "changed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            f"old_status IN {STATUSES} AND new_status IN {STATUSES} AND old_status <> new_status",
            name=op.f("ck_attendance_adjustments_statuses"),
        ),
        sa.ForeignKeyConstraint(
            ["record_id"],
            [f"{SCHEMA}.attendance_records.id"],
            name=op.f("fk_attendance_adjustments_record_id_attendance_records"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_attendance_adjustments")),
        schema=SCHEMA,
    )
    op.create_index(
        op.f("ix_app_attendance_adjustments_record_id"),
        "attendance_adjustments",
        ["record_id"],
        schema=SCHEMA,
    )
    op.execute(KEEP_HISTORY_FUNCTION)
    op.execute(APPLY_ADJUSTMENT_FUNCTION)
    op.execute(
        "CREATE TRIGGER attendance_adjustments_apply AFTER INSERT ON app.attendance_adjustments"
        " FOR EACH ROW EXECUTE FUNCTION app.attendance_apply_adjustment()"
    )
    for table in ("meetings", "attendance_records", "attendance_adjustments"):
        op.execute(
            f"CREATE TRIGGER {table}_keep_history BEFORE UPDATE OR DELETE ON app.{table}"
            " FOR EACH ROW EXECUTE FUNCTION app.attendance_keep_history()"
        )
        op.execute(
            f"CREATE TRIGGER {table}_no_truncate BEFORE TRUNCATE ON app.{table}"
            " FOR EACH STATEMENT EXECUTE FUNCTION app.attendance_keep_history()"
        )


def downgrade() -> None:
    held = (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT (SELECT count(*) FROM app.meetings)"
                " + (SELECT count(*) FROM app.attendance_records)"
            )
        )
        .scalar()
    )
    if held and os.environ.get("ALLOW_ATTENDANCE_DROP") != "yes":
        raise RuntimeError(
            "Downgrading 0015 deletes every meeting and attendance record. "
            "Set ALLOW_ATTENDANCE_DROP=yes on a test database to continue."
        )
    op.drop_table("attendance_adjustments", schema=SCHEMA)
    op.drop_table("attendance_records", schema=SCHEMA)
    op.drop_table("meetings", schema=SCHEMA)
    op.execute("DROP FUNCTION app.attendance_keep_history()")
    op.execute("DROP FUNCTION app.attendance_apply_adjustment()")
