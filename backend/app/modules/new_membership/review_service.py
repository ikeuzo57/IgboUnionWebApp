"""Officers reading and deciding membership applications.

Every read and every decision is audited in the same transaction. Audit entries hold ids and
fixed words only: never a name, an address or the reason an officer typed.
"""

import unicodedata
import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.dues import service as dues
from app.modules.dues.schemas import ApprovalPaymentIn
from app.modules.members import repository as members
from app.modules.new_membership import review_repository as repository
from app.modules.new_membership.models import NewMembership, NewMembershipStatus
from app.modules.new_membership.review_schemas import (
    ApplicationDetail,
    ApplicationPage,
    ApplicationSummary,
    ListView,
    PossibleDuplicate,
)

READ_PERMISSIONS = ("members.read", "view.all")
DECIDE_PERMISSIONS = ("members.approve", "approvals.backup")

# Still waiting for a decision.
OPEN = (
    NewMembershipStatus.SUBMITTED,
    NewMembershipStatus.IN_REVIEW,
    NewMembershipStatus.NEEDS_INFO,
)
VIEWS: dict[str, tuple[str, ...] | None] = {
    "pending": OPEN,
    "approved": (NewMembershipStatus.APPROVED,),
    "rejected": (NewMembershipStatus.REJECTED,),
    "all": None,
}


class NotFound(Exception):  # noqa: N818
    pass


class AlreadyDecided(Exception):  # noqa: N818
    pass


class OwnApplication(Exception):  # noqa: N818
    pass


def is_own(user: CurrentUser, application: NewMembership) -> bool:
    # Without an address to compare, assume it could be theirs.
    if not user.email:
        return True
    return unicodedata.normalize("NFKC", user.email).lower() == application.email


def may_decide(user: CurrentUser) -> bool:
    return bool(user.permissions & set(DECIDE_PERMISSIONS))


def _summary(application: NewMembership) -> dict:
    return {name: getattr(application, name) for name in ApplicationSummary.model_fields}


def _audit(
    session: Session,
    user: CurrentUser,
    action: str,
    target_id: str,
    detail: dict | None = None,
    target_type: str = "application",
) -> None:
    record_audit(
        session,
        actor_id=user.id,
        actor_kind="user",
        action=action,
        target_type=target_type,
        target_id=target_id,
        detail=detail,
    )


def list_applications(
    session: Session, user: CurrentUser, view: ListView, limit: int, offset: int
) -> ApplicationPage:
    rows, total = repository.page(session, VIEWS[view], limit, offset)
    result = ApplicationPage(
        items=[ApplicationSummary(**_summary(row)) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )
    _audit(
        session,
        user,
        "application.list",
        view,
        {"ids": [str(row.id) for row in rows]},
        target_type="application_list",
    )
    session.commit()
    return result


def read(session: Session, user: CurrentUser, application_id: uuid.UUID) -> ApplicationDetail:
    application = repository.get(session, application_id)
    if application is None:
        raise NotFound
    duplicates = []
    for other in repository.similar_to(session, application):
        matches = []
        if other.email == application.email:
            matches.append("email")
        if repository.digits(other.phone) == repository.digits(application.phone):
            matches.append("phone")
        if (other.first_name.lower(), other.last_name.lower()) == (
            application.first_name.lower(),
            application.last_name.lower(),
        ):
            matches.append("name")
        duplicates.append(PossibleDuplicate(**_summary(other), matches=matches))
    own = is_own(user, application)
    allowed = may_decide(user) and not own
    result = ApplicationDetail(
        **_summary(application),
        phone=application.phone,
        marital_status=application.marital_status,
        birth_month=application.birth_month,
        birth_day=application.birth_day,
        adult_confirmed_at=application.adult_confirmed_at,
        heard_about=application.heard_about,
        heard_about_note=application.heard_about_note,
        decided_at=application.decided_at,
        decision_note=application.decision_note,
        duplicates=duplicates,
        can_approve=allowed and application.status in OPEN,
        can_reject=allowed and application.status in (*OPEN, NewMembershipStatus.APPROVED),
        is_own=own,
    )
    detail = {"also_shown": [str(item.id) for item in duplicates]} if duplicates else None
    _audit(session, user, "application.read", str(application_id), detail)
    session.commit()
    return result


def _decide(
    session: Session,
    user: CurrentUser,
    application_id: uuid.UUID,
    new_status: NewMembershipStatus,
    from_statuses: tuple[str, ...],
    note: str | None,
    payment: ApprovalPaymentIn | None = None,
) -> NewMembershipStatus:
    application = repository.lock(session, application_id)
    if application is None:
        raise NotFound
    if is_own(user, application):
        raise OwnApplication
    if payment is not None:
        # Checked before anything changes, so a bad payment leaves the application untouched.
        dues.validate_approval(application.marital_status, payment)
    previous = application.status
    changed = repository.decide(
        session,
        application_id,
        from_statuses,
        {
            "status": new_status,
            "decided_at": datetime.now(UTC),
            "decided_by": user.id,
            "decision_note": note,
        },
    )
    if not changed:
        session.rollback()
        raise AlreadyDecided
    detail: dict = {"from": previous}
    if new_status == NewMembershipStatus.APPROVED:
        # The person becomes a member in the same transaction as the approval.
        member = members.create_from_application(session, application)
        detail["member"] = str(member.id)
        if payment is not None:
            # The $50 registration, and any Superfund or dues paid with it, counts at once.
            detail["payment"] = str(dues.record_at_approval(session, user, member, payment))
    elif previous == NewMembershipStatus.APPROVED:
        # Rejecting an approval takes the membership away, but the record stays.
        inactive = members.deactivate_for_application(session, application_id)
        if inactive:
            detail["member_made_inactive"] = str(inactive)
    # The President or Vice President acting in place of the Treasurer or Financial Secretary.
    if "members.approve" not in user.permissions:
        detail["backup"] = True
    action = "approve" if new_status == NewMembershipStatus.APPROVED else "reject"
    _audit(session, user, f"application.{action}", str(application_id), detail)
    session.commit()
    return new_status


def approve(
    session: Session, user: CurrentUser, application_id: uuid.UUID, payment: ApprovalPaymentIn
) -> NewMembershipStatus:
    return _decide(session, user, application_id, NewMembershipStatus.APPROVED, OPEN, None, payment)


def reject(
    session: Session, user: CurrentUser, application_id: uuid.UUID, reason: str, seen_status: str
) -> NewMembershipStatus:
    return _decide(
        session, user, application_id, NewMembershipStatus.REJECTED, (seen_status,), reason
    )
