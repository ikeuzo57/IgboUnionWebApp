from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute
from app.modules.new_membership import service
from app.modules.new_membership.schemas import NewMembershipIn, NewMembershipReceipt

router = APIRouter(tags=["new_membership"], route_class=SizeLimitedRoute)


@router.post(
    "/new_membership",
    response_model=NewMembershipReceipt,
    status_code=status.HTTP_202_ACCEPTED,
    responses={
        413: {"description": "Request too large"},
        429: {"description": "Too many requests"},
    },
)
def apply(data: NewMembershipIn, session: Annotated[Session, Depends(get_session)]):
    if service.submit(session, data) is service.Outcome.BUSY:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Try again later")
    return NewMembershipReceipt()
