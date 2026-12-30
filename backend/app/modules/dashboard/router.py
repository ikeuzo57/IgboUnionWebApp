"""The Executive Dashboard endpoint. Every officer may read it: the totals are read out to members
at meetings. It never carries a member's balance or what they owe (those stay on the Dues pages)."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.modules.auth.dependencies import CurrentUser, current_user, forbidden
from app.modules.dashboard import service
from app.modules.dashboard.schemas import Dashboard

router = APIRouter(prefix="/admin/dashboard", tags=["dashboard"])


def officer_user(user: Annotated[CurrentUser, Depends(current_user)]) -> CurrentUser:
    """Someone who holds an office (so has passed the second step) and at least one permission. A
    member with no office, and the reserved role that holds nothing, are refused."""
    if not user.mfa_required or not user.mfa_verified or not user.permissions:
        raise forbidden()
    return user


Officer = Annotated[CurrentUser, Depends(officer_user)]
Database = Annotated[Session, Depends(get_session)]


@router.get(
    "",
    response_model=Dashboard,
    responses={
        401: {"description": "Not signed in"},
        403: {"description": "Not an officer"},
        422: {"description": "Not a sensible date range"},
    },
)
def read_dashboard(
    _user: Officer,
    session: Database,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
):
    try:
        return service.build(session, start, end)
    except service.BadRange:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not a sensible date range"
        ) from None
