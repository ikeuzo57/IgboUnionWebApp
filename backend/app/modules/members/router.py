import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute
from app.modules.auth.dependencies import CurrentUser, require_any_permission
from app.modules.members import service
from app.modules.members.schemas import (
    ListView,
    MemberDetail,
    MemberMaritalIn,
    MemberMaritalOut,
    MemberPage,
    MemberStatusIn,
    MemberStatusOut,
)

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
SEARCH_MAX = 100
MAX_OFFSET = 10_000

router = APIRouter(
    prefix="/admin/members",
    tags=["members"],
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}},
)
# Reading has no request body, so only the routes that change something limit its size.
changes = APIRouter(route_class=SizeLimitedRoute)

Reader = Annotated[CurrentUser, Depends(require_any_permission(*service.READ_PERMISSIONS))]
Changer = Annotated[CurrentUser, Depends(require_any_permission(*service.CHANGE_PERMISSIONS))]
Database = Annotated[Session, Depends(get_session)]

NOT_FOUND = {404: {"description": "No such member"}}
CHANGE_ERRORS = {**NOT_FOUND, 409: {"description": "Changed by someone else"}}


def answer(change: Callable[[], object]):
    try:
        return change()
    except service.NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None
    except service.OwnRecord:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Forbidden") from None
    except service.Conflict:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Changed meanwhile") from None


@router.get("", response_model=MemberPage)
def list_members(
    user: Reader,
    session: Database,
    view: ListView = "active",
    q: Annotated[str | None, Query(max_length=SEARCH_MAX)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    # Deep enough for any list this size; a search that deep should be narrowed instead.
    offset: Annotated[int, Query(ge=0, le=MAX_OFFSET)] = 0,
):
    return service.list_members(session, user, view, (q or "").strip() or None, limit, offset)


@router.get("/{member_id}", response_model=MemberDetail, responses=NOT_FOUND)
def read_member(member_id: uuid.UUID, user: Reader, session: Database):
    return answer(lambda: service.read(session, user, member_id))


@changes.post("/{member_id}/status", response_model=MemberStatusOut, responses=CHANGE_ERRORS)
def change_status(member_id: uuid.UUID, data: MemberStatusIn, user: Changer, session: Database):
    return answer(
        lambda: service.set_status(
            session, user, member_id, data.seen_status, data.status, data.note
        )
    )


@changes.post(
    "/{member_id}/marital-status", response_model=MemberMaritalOut, responses=CHANGE_ERRORS
)
def change_marital_status(
    member_id: uuid.UUID, data: MemberMaritalIn, user: Changer, session: Database
):
    return answer(
        lambda: service.set_marital_status(
            session, user, member_id, data.seen_marital_status, data.marital_status, data.note
        )
    )


router.include_router(changes)
