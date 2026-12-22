import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute
from app.modules.auth.dependencies import CurrentUser, require_permission
from app.modules.messages import service
from app.modules.messages.schemas import (
    ListView,
    MessageCounts,
    MessageDetail,
    MessagePage,
    StatusIn,
    StatusOut,
)

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50

router = APIRouter(
    prefix="/admin/messages",
    tags=["contact messages"],
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}},
)
# Reading the list has no request body, so only the routes that change something limit its size.
changes = APIRouter(route_class=SizeLimitedRoute)

Manager = Annotated[CurrentUser, Depends(require_permission(service.MANAGE_PERMISSION))]
Database = Annotated[Session, Depends(get_session)]

NOT_FOUND = {404: {"description": "No such message"}}


@router.get("", response_model=MessagePage)
def list_messages(
    user: Manager,
    session: Database,
    view: ListView = "new",
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
):
    return service.list_messages(session, user, view, limit, offset)


# Counts only: no names, addresses or text, so nothing to record.
@router.get("/counts", response_model=MessageCounts)
def counts(_user: Manager, session: Database):
    return service.counts(session)


# A POST, not a GET, because opening changes the message (new becomes read): the API itself
# never changes anything on a GET. The Admin Portal page calls this while it is drawn, so a
# signed-in Secretary who follows a link to a message's page also marks it read (low risk,
# docs/BACKLOG.md). Links in the portal are not prefetched.
@changes.post("/{message_id}/open", response_model=MessageDetail, responses=NOT_FOUND)
def open_message(message_id: uuid.UUID, user: Manager, session: Database):
    try:
        return service.open_message(session, user, message_id)
    except service.NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None


@changes.post(
    "/{message_id}/status",
    response_model=StatusOut,
    responses={**NOT_FOUND, 409: {"description": "Changed by someone else"}},
)
def change_status(message_id: uuid.UUID, data: StatusIn, user: Manager, session: Database):
    try:
        return StatusOut(
            status=service.set_status(session, user, message_id, data.seen_status, data.status)
        )
    except service.NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None
    except service.Conflict:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Changed meanwhile") from None


router.include_router(changes)
