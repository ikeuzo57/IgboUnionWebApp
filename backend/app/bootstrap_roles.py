"""Give or take away a role from the command line.

For the first Super Admin, a second Super Admin, and emergency removal, until the role screens
(ADM-009) exist. It runs as the API role and writes an audit entry with every change. It does
nothing unless --confirm is given. Run it only with the owner's go-ahead.

Who may run it, so that no change is anonymous:
  * While nobody holds SUPER_ADMIN yet, the first grant needs no operator.
  * After that, --operator must be the id of a current SUPER_ADMIN, and not the person being
    changed. Nobody can grant or revoke a role for themselves.
  * If no Super Admin can be reached, --break-glass allows it without an operator. The audit
    entry says so.
--reason is a short, plain note kept in the audit entry. Do not put personal details in it.

    python -m app.bootstrap_roles grant --auth-user-id <uuid> --role SUPER_ADMIN \\
        --reason "first Super Admin" --confirm
    python -m app.bootstrap_roles revoke --auth-user-id <uuid> --role TREASURER \\
        --operator <super-admin-uuid> --reason "left office" --confirm
"""

import argparse
import sys
import uuid

from sqlalchemy.orm import Session

from app.config import Settings
from app.db import create_db_engine, require_tls_outside_local
from app.modules.auth import repository, service
from app.modules.roles.repository import serialise_role_changes

MAX_REASON_CHARS = 200
SUPER_ADMIN = "SUPER_ADMIN"


class NotAllowed(Exception):  # noqa: N818
    """The operator may not make this change. The reason is deliberately not spelled out."""


def run(
    session: Session,
    action: str,
    user_id: uuid.UUID,
    role: str,
    *,
    reason: str,
    operator: uuid.UUID | None = None,
    break_glass: bool = False,
) -> service.Change:
    """Apply one change and commit it together with its audit entry."""
    # Wait for any confirmation in progress, so the count of people who can confirm stays true.
    serialise_role_changes(session)
    detail: dict = {"reason": reason}
    if operator is not None:
        if operator == user_id or not repository.has_role(session, operator, SUPER_ADMIN):
            raise NotAllowed
    elif break_glass:
        detail["break_glass"] = True
    elif repository.count_role_holders(session, SUPER_ADMIN) > 0:
        raise NotAllowed
    apply = service.grant_role if action == "grant" else service.revoke_role
    change = apply(session, user_id, role, actor_id=operator, actor_kind="cli", detail=detail)
    session.commit()
    return change


def reason_text(value: str) -> str:
    value = value.strip()
    if not value or len(value) > MAX_REASON_CHARS:
        raise argparse.ArgumentTypeError(f"give a reason of 1 to {MAX_REASON_CHARS} characters")
    return value


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.bootstrap_roles",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("action", choices=("grant", "revoke"))
    parser.add_argument("--auth-user-id", required=True, type=uuid.UUID)
    parser.add_argument("--role", required=True)
    parser.add_argument("--reason", required=True, type=reason_text)
    parser.add_argument("--operator", type=uuid.UUID, help="a current SUPER_ADMIN, not the target")
    parser.add_argument("--break-glass", action="store_true", help="no Super Admin is reachable")
    parser.add_argument("--confirm", action="store_true", help="required; nothing runs without it")
    args = parser.parse_args(argv)
    if args.operator is not None and args.break_glass:
        print("Use either --operator or --break-glass, not both.", file=sys.stderr)
        return 2
    if not args.confirm:
        print("Refusing to run without --confirm.", file=sys.stderr)
        return 2
    settings = Settings()
    if settings.database_url is None:
        print("DATABASE_URL is not set.", file=sys.stderr)
        return 2
    # A URL can hold a password, so it is never printed, not even in an error.
    url = settings.database_url.get_secret_value()
    require_tls_outside_local(url, settings.app_env)
    engine = create_db_engine(url)
    try:
        with Session(engine) as session:
            try:
                change = run(
                    session,
                    args.action,
                    args.auth_user_id,
                    args.role,
                    reason=args.reason,
                    operator=args.operator,
                    break_glass=args.break_glass,
                )
            except service.UnknownRole:
                print("Unknown role.", file=sys.stderr)
                return 1
            except NotAllowed:
                print("Not allowed. See the help text for who may run this.", file=sys.stderr)
                return 1
    finally:
        engine.dispose()
    print(f"{change.value}: {args.role} for {args.auth_user_id}")
    return 1 if args.action == "revoke" and change is service.Change.UNCHANGED else 0


if __name__ == "__main__":
    raise SystemExit(main())
