from collections.abc import Callable, Coroutine
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.routing import APIRoute
from sqlalchemy.orm import Session

from app.db import get_session
from app.modules.contact import service
from app.modules.contact.schemas import ContactIn, ContactReceipt

# Counts bytes, not characters: 5,000 characters of emoji or JSON-escaped text is about 30 kB.
MAX_BODY_BYTES = 40 * 1024


class SizeLimitedRoute(APIRoute):
    """Refuses a body that is too large, or has no declared size, before it is read."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def limited(request: Request) -> Response:
            declared = request.headers.get("content-length")
            if declared is None or not declared.isdigit() or int(declared) > MAX_BODY_BYTES:
                raise HTTPException(status_code=413, detail="Message too large")
            return await handler(request)

        return limited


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
