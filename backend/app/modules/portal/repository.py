import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.members.models import Member


def member_for_user(session: Session, user_id: uuid.UUID) -> Member | None:
    """The member whose sign-in account this is (set when the person accepts their invitation)."""
    return session.scalar(select(Member).where(Member.auth_user_id == user_id))
