"""Officers reading the Contact messages.

Every list, every opening and every status change is audited in the same transaction. Audit
entries hold ids and fixed words only: never a name, an email address or the message text.
"""

import uuid

from sqlalchemy.orm import Session

from app.modules.auth.dependencies import CurrentUser
from app.modules.auth.service import record_audit
from app.modules.contact.models import ContactMessage, ContactStatus
from app.modules.messages import repository
from app.modules.messages.schemas import (
    ListView,
    MessageCounts,
    MessageDetail,
    MessagePage,
    MessageSummary,
)

MANAGE_PERMISSION = "messages.manage"

VIEWS: dict[str, tuple[str, ...] | None] = {
    "new": (ContactStatus.NEW,),
    "read": (ContactStatus.READ,),
    "archived": (ContactStatus.ARCHIVED,),
    "all": None,
}


class NotFound(Exception):  # noqa: N818
    pass


class Conflict(Exception):  # noqa: N818
    """The message is no longer in the status the officer saw."""


def _summary(message: ContactMessage) -> dict:
    return {name: getattr(message, name) for name in MessageSummary.model_fields}


def _audit(
    session: Session,
    user: CurrentUser,
    action: str,
    target_id: str,
    detail: dict | None = None,
    target_type: str = "contact_message",
) -> None:
    record_audit(
        session,
        actor_id=user.id,
        actor_kind="user",
        action=f"message.{action}",
        target_type=target_type,
        target_id=target_id,
        detail=detail,
    )


def counts(session: Session) -> MessageCounts:
    return MessageCounts(new=repository.count_new(session))


def list_messages(
    session: Session, user: CurrentUser, view: ListView, limit: int, offset: int
) -> MessagePage:
    rows, total = repository.page(session, VIEWS[view], limit, offset)
    result = MessagePage(
        items=[MessageSummary(**_summary(row)) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )
    _audit(
        session,
        user,
        "list",
        view,
        {"ids": [str(row.id) for row in rows]},
        target_type="contact_message_list",
    )
    session.commit()
    return result


def open_message(session: Session, user: CurrentUser, message_id: uuid.UUID) -> MessageDetail:
    """Show the whole message. A new one becomes read, by whoever opens it first."""
    message = repository.lock(session, message_id)
    if message is None:
        raise NotFound
    previous = message.status
    if previous == ContactStatus.NEW:
        message.status = ContactStatus.READ
    result = MessageDetail(**_summary(message), message=message.message)
    _audit(session, user, "read", str(message_id), {"from": previous})
    session.commit()
    return result


def set_status(
    session: Session, user: CurrentUser, message_id: uuid.UUID, seen: str, new: str
) -> str:
    if seen == new:
        # Already as asked: nothing to change and nothing to record.
        return new
    if not repository.change_status(session, message_id, seen, new):
        exists = repository.lock(session, message_id) is not None
        session.rollback()
        raise Conflict if exists else NotFound
    _audit(session, user, "status", str(message_id), {"from": seen, "to": new})
    session.commit()
    return new
