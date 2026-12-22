import uuid
from collections.abc import Sequence

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.modules.contact.models import ContactMessage


def page(
    session: Session, statuses: Sequence[str] | None, limit: int, offset: int
) -> tuple[list[ContactMessage], int]:
    query = select(ContactMessage)
    count = select(func.count()).select_from(ContactMessage)
    if statuses is not None:
        query = query.where(ContactMessage.status.in_(statuses))
        count = count.where(ContactMessage.status.in_(statuses))
    query = query.order_by(ContactMessage.created_at.desc(), ContactMessage.id)
    return list(session.scalars(query.limit(limit).offset(offset))), session.scalar(count) or 0


def count_new(session: Session) -> int:
    query = select(func.count()).select_from(ContactMessage).where(ContactMessage.status == "new")
    return session.scalar(query) or 0


def lock(session: Session, message_id: uuid.UUID) -> ContactMessage | None:
    """The message, held until the transaction ends so its status cannot change meanwhile."""
    return session.get(ContactMessage, message_id, with_for_update=True, populate_existing=True)


def change_status(session: Session, message_id: uuid.UUID, seen: str, new: str) -> bool:
    """Change the status only if it is still the one the officer saw.

    One statement, so of two officers acting at once only the first changes anything.
    """
    statement = (
        update(ContactMessage)
        .where(ContactMessage.id == message_id, ContactMessage.status == seen)
        .values(status=new)
        .returning(ContactMessage.id)
        .execution_options(synchronize_session="fetch")
    )
    return session.execute(statement).first() is not None
