import uuid
from collections.abc import Sequence
from datetime import date

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.orm import Session

from app.modules.gallery.models import MediaAsset
from app.modules.sponsors.models import Sponsor

# More than the Home page would ever show; it only bounds the answer.
MAX_SPONSORS = 200
ORDER = (Sponsor.sort_order, func.lower(Sponsor.name), Sponsor.id)


def showing_on(day: date) -> list[ColumnElement[bool]]:
    return [
        Sponsor.is_published,
        or_(Sponsor.starts_on.is_(None), Sponsor.starts_on <= day),
        or_(Sponsor.ends_on.is_(None), Sponsor.ends_on >= day),
    ]


def showing(session: Session, day: date) -> Sequence[Sponsor]:
    query = select(Sponsor).where(*showing_on(day)).order_by(*ORDER).limit(MAX_SPONSORS)
    return session.scalars(query).all()


def count_showing(session: Session, day: date) -> int:
    query = select(func.count()).select_from(Sponsor).where(*showing_on(day))
    return session.scalar(query) or 0


def every(session: Session) -> Sequence[Sponsor]:
    return session.scalars(select(Sponsor).order_by(*ORDER).limit(MAX_SPONSORS)).all()


def asset(session: Session, asset_id: uuid.UUID) -> MediaAsset | None:
    return session.get(MediaAsset, asset_id)


def get(session: Session, sponsor_id: uuid.UUID) -> Sponsor | None:
    return session.get(Sponsor, sponsor_id)


def lock(session: Session, sponsor_id: uuid.UUID) -> Sponsor | None:
    """The sponsor, held until the transaction ends so it cannot change meanwhile."""
    return session.get(Sponsor, sponsor_id, with_for_update=True, populate_existing=True)


def add(session: Session, sponsor: Sponsor) -> None:
    session.add(sponsor)
    session.flush()
