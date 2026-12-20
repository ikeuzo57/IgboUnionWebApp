import uuid
from collections.abc import Sequence

from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.modules.new_membership.models import NewMembership

MAX_DUPLICATES = 10


def digits(phone: str) -> str:
    return "".join(character for character in phone if character in "0123456789")


def page(
    session: Session, statuses: Sequence[str] | None, limit: int, offset: int
) -> tuple[list[NewMembership], int]:
    query = select(NewMembership)
    count = select(func.count()).select_from(NewMembership)
    if statuses is not None:
        query = query.where(NewMembership.status.in_(statuses))
        count = count.where(NewMembership.status.in_(statuses))
    query = query.order_by(NewMembership.created_at.desc(), NewMembership.id)
    return list(session.scalars(query.limit(limit).offset(offset))), session.scalar(count) or 0


def get(session: Session, application_id: uuid.UUID) -> NewMembership | None:
    return session.get(NewMembership, application_id)


def lock(session: Session, application_id: uuid.UUID) -> NewMembership | None:
    """The application, held until the transaction ends so its status cannot change meanwhile."""
    return session.get(NewMembership, application_id, with_for_update=True, populate_existing=True)


def similar_to(session: Session, application: NewMembership) -> list[NewMembership]:
    """Other applications with the same email address, phone number or full name."""
    query = (
        select(NewMembership)
        .where(
            NewMembership.id != application.id,
            or_(
                NewMembership.email == application.email,
                func.regexp_replace(NewMembership.phone, "[^0-9]", "", "g")
                == digits(application.phone),
                (func.lower(NewMembership.first_name) == func.lower(application.first_name))
                & (func.lower(NewMembership.last_name) == func.lower(application.last_name)),
            ),
        )
        .order_by(NewMembership.created_at.desc())
        .limit(MAX_DUPLICATES)
    )
    return list(session.scalars(query))


def decide(
    session: Session, application_id: uuid.UUID, from_statuses: Sequence[str], values: dict
) -> bool:
    """Change the application only if it is still in one of the expected statuses.

    One statement, so of two officers deciding at once only the first changes anything.
    """
    statement = (
        update(NewMembership)
        .where(NewMembership.id == application_id, NewMembership.status.in_(from_statuses))
        .values(**values)
        .returning(NewMembership.id)
        .execution_options(synchronize_session="fetch")
    )
    return session.execute(statement).first() is not None
