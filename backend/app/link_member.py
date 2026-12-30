"""Link a sign-in account to a member record, from the command line, for trying the member portal
before invitations exist (MEM-006 waits for the Union's email domain).

It sets members.auth_user_id and gives the account the MEMBER role, the two things accepting an
invitation will do, and writes an audit entry. It runs only against a database on this machine
(APP_ENV=local and a loopback or Compose host); there is no override, so it cannot be pointed at
UAT or production by mistake. It does nothing without --confirm. Keep the reason short and free of
personal details: it is stored as typed.

Create the test account first (Supabase dashboard, Authentication, Users, Add user, Create new
user, with a password and auto-confirm), copy its User UID, then from backend/:

    uv run --env-file .env python -m app.link_member --member-no IU-2026-0001 \\
        --auth-user-id <uuid> --reason "local test" --confirm

Undo it with --unlink. Only ids and the member number are printed.
"""

import argparse
import sys
import uuid
from enum import StrEnum

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import LOOPBACK_HOSTS, create_db_engine, parse_database_url
from app.modules.auth import service as auth_service
from app.modules.auth.service import record_audit
from app.modules.members.models import Member

MAX_REASON_CHARS = 200
ROLE = "MEMBER"
# A database on this machine: loopback, or the Compose service when run inside the local stack.
LOCAL_HOSTS = (*LOOPBACK_HOSTS, "db")


def is_local_database(url: str, app_env: str) -> bool:
    """Whether the URL really points at a database on this machine. The label APP_ENV=local is not
    enough: a developer's file can hold local settings and a remote URL."""
    if app_env != "local":
        return False
    parsed = parse_database_url(url)
    # "?host=" and "?hostaddr=" override the host in the URL.
    if "host" in parsed.query or "hostaddr" in parsed.query:
        return False
    return parsed.host in LOCAL_HOSTS


class Result(StrEnum):
    LINKED = "linked"
    UNLINKED = "unlinked"
    UNCHANGED = "unchanged"


class Refused(Exception):  # noqa: N818
    """The change cannot be made. The caller prints a fixed sentence, never what was found."""


def run(
    session: Session,
    member_no: str,
    user_id: uuid.UUID,
    *,
    reason: str,
    unlink: bool = False,
) -> Result:
    member = session.scalar(select(Member).where(Member.member_no == member_no).with_for_update())
    if member is None:
        raise Refused
    detail: dict = {"reason": reason}
    if unlink:
        if member.auth_user_id != user_id:
            return Result.UNCHANGED
        member.auth_user_id = None
        auth_service.revoke_role(
            session, user_id, ROLE, actor_id=None, actor_kind="cli", detail=detail
        )
        _audit(session, "unlink", member, detail)
        session.commit()
        return Result.UNLINKED
    if member.status != "active":
        # A member who has left gets no sign-in.
        raise Refused
    if member.auth_user_id == user_id:
        # Already linked: put right a role that was taken away, otherwise nothing to do.
        change = auth_service.grant_role(
            session, user_id, ROLE, actor_id=None, actor_kind="cli", detail=detail
        )
        if change is auth_service.Change.UNCHANGED:
            return Result.UNCHANGED
        session.commit()
        return Result.LINKED
    taken = session.scalar(select(Member.id).where(Member.auth_user_id == user_id))
    if member.auth_user_id is not None or taken is not None:
        # Either the member already has an account, or this account already belongs to a member.
        raise Refused
    member.auth_user_id = user_id
    try:
        session.flush()
    except IntegrityError:
        # Another run linked this account to someone else a moment ago.
        session.rollback()
        raise Refused from None
    auth_service.grant_role(session, user_id, ROLE, actor_id=None, actor_kind="cli", detail=detail)
    _audit(session, "link", member, detail)
    session.commit()
    return Result.LINKED


def _audit(session: Session, action: str, member: Member, detail: dict) -> None:
    record_audit(
        session,
        actor_id=None,
        actor_kind="cli",
        action=f"member.{action}",
        target_type="member",
        target_id=str(member.id),
        detail=detail,
    )


def reason_text(value: str) -> str:
    value = value.strip()
    if not value or len(value) > MAX_REASON_CHARS:
        raise argparse.ArgumentTypeError(f"give a reason of 1 to {MAX_REASON_CHARS} characters")
    return value


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.link_member",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--member-no", required=True, help="such as IU-2026-0001")
    parser.add_argument("--auth-user-id", required=True, type=uuid.UUID)
    parser.add_argument("--reason", required=True, type=reason_text)
    parser.add_argument("--unlink", action="store_true", help="undo a link")
    parser.add_argument("--confirm", action="store_true", help="required; nothing runs without it")
    args = parser.parse_args(argv)
    if not args.confirm:
        print("Refusing to run without --confirm.", file=sys.stderr)
        return 2
    settings = Settings()
    if settings.database_url is None:
        print("DATABASE_URL is not set.", file=sys.stderr)
        return 2
    # A URL can hold a password, so it is never printed, not even in an error.
    url = settings.database_url.get_secret_value()
    if not is_local_database(url, settings.app_env):
        print("This only runs against a database on this machine (APP_ENV=local).", file=sys.stderr)
        return 2
    engine = create_db_engine(url)
    try:
        with Session(engine) as session:
            try:
                result = run(
                    session,
                    args.member_no,
                    args.auth_user_id,
                    reason=args.reason,
                    unlink=args.unlink,
                )
            except Refused:
                print(
                    "Not done: no such member, or one of them is already linked.", file=sys.stderr
                )
                return 1
    finally:
        engine.dispose()
    print(f"{result.value}: {args.member_no} for {args.auth_user_id}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
