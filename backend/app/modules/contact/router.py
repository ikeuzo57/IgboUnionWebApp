from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute
from app.modules.contact import service
from app.modules.contact.schemas import ContactIn, ContactReceipt

router = APIRouter(tags=["contact"], route_class=SizeLimitedRoute)


@router.post(
    "/contact",
    response_model=ContactReceipt,
    status_code=status.HTTP_202_ACCEPTED,
    responses={
        413: {"description": "Message too large"},
        429: {"description": "Too many messages"},
    },
)
def send_message(data: ContactIn, session: Annotated[Session, Depends(get_session)]):
    if service.submit(session, data) is service.Outcome.BUSY:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Try again later")
    return ContactReceipt()
