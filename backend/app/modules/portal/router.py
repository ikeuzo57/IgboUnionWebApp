"""The member portal's own endpoints. Only a signed-in member (role MEMBER) reaches them, and each
answers about that member alone."""

from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.modules.auth.dependencies import CurrentUser, current_user, forbidden
from app.modules.portal import service
from app.modules.portal.schemas import MyAttendance, MyDashboard, MyDues

router = APIRouter(prefix="/me", tags=["member portal"])


def member_user(user: Annotated[CurrentUser, Depends(current_user)]) -> CurrentUser:
    """A signed-in member. An officer who is also a member needs their second factor, as always;
    someone who is only a member does not."""
    if "MEMBER" not in user.roles or not (user.mfa_verified or not user.mfa_required):
        raise forbidden()
    return user


Member = Annotated[CurrentUser, Depends(member_user)]
Database = Annotated[Session, Depends(get_session)]

ERRORS = {
    401: {"description": "Not signed in"},
    403: {"description": "Not a member, or no longer one"},
    404: {"description": "This sign-in is not linked to a member record"},
}


def answer(read: Callable[[], object]):
    try:
        return read()
    except service.NotAMember:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None
    except service.Inactive:
        raise forbidden() from None
    except service.BadYear:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not a sensible year"
        ) from None


@router.get("/dashboard", response_model=MyDashboard, responses=ERRORS)
def my_dashboard(user: Member, session: Database):
    return answer(lambda: service.dashboard(session, user))


@router.get("/dues", response_model=MyDues, responses=ERRORS)
def my_dues(user: Member, session: Database):
    return answer(lambda: service.dues(session, user))


@router.get("/attendance", response_model=MyAttendance, responses=ERRORS)
def my_attendance(
    user: Member, session: Database, year: Annotated[int | None, Query(ge=2000, le=2100)] = None
):
    return answer(lambda: service.attendance(session, user, year))
