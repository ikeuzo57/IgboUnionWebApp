import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute
from app.modules.auth.dependencies import CurrentUser, require_any_permission, require_permission
from app.modules.roles import service
from app.modules.roles.schemas import (
    RoleChangeIn,
    RoleChangeOut,
    RoleChangePage,
    RoleDecisionIn,
    RoleList,
    RolePeoplePage,
)

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
SEARCH_MAX = 100
MAX_OFFSET = 10_000

router = APIRouter(
    prefix="/admin/roles",
    tags=["roles"],
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}},
)
# Reading has no request body, so only the routes that change something limit its size.
changes = APIRouter(route_class=SizeLimitedRoute)

Reader = Annotated[CurrentUser, Depends(require_any_permission(*service.READ_PERMISSIONS))]
Searcher = Annotated[CurrentUser, Depends(require_permission(service.PEOPLE_PERMISSION))]
Requester = Annotated[CurrentUser, Depends(require_permission(service.REQUEST_PERMISSION))]
Decider = Annotated[CurrentUser, Depends(require_permission(service.DECIDE_PERMISSION))]
Database = Annotated[Session, Depends(get_session)]

CHANGE_ERRORS = {
    404: {"description": "No such request, or the person cannot sign in"},
    409: {"description": "Not possible now"},
    422: {"description": "An office this page does not manage, or too few confirmers would remain"},
}


def answer(change: Callable[[], object]):
    try:
        return change()
    except service.NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None
    except service.OwnEntry:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Forbidden") from None
    except service.NotAccepted:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not accepted") from None
    except service.Conflict:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Conflict") from None


@router.get("", response_model=RoleList)
def list_roles(user: Reader, session: Database):
    return service.list_roles(session)


@router.get("/people", response_model=RolePeoplePage)
def list_people(
    user: Searcher,
    session: Database,
    q: Annotated[str | None, Query(max_length=SEARCH_MAX)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    offset: Annotated[int, Query(ge=0, le=MAX_OFFSET)] = 0,
):
    return service.list_people(session, (q or "").strip() or None, limit, offset)


@router.get("/changes", response_model=RoleChangePage)
def list_changes(
    user: Reader,
    session: Database,
    history: bool = False,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    offset: Annotated[int, Query(ge=0, le=MAX_OFFSET)] = 0,
):
    return service.list_changes(session, user, not history, limit, offset)


@changes.post(
    "/changes",
    response_model=RoleChangeOut,
    status_code=status.HTTP_201_CREATED,
    responses=CHANGE_ERRORS,
)
def request_change(data: RoleChangeIn, user: Requester, session: Database):
    return answer(lambda: service.request(session, user, data))


@changes.post("/changes/{change_id}/confirm", response_model=RoleChangeOut, responses=CHANGE_ERRORS)
def confirm(change_id: uuid.UUID, data: RoleDecisionIn, user: Decider, session: Database):
    return answer(lambda: service.confirm(session, user, change_id, data))


@changes.post("/changes/{change_id}/reject", response_model=RoleChangeOut, responses=CHANGE_ERRORS)
def reject(change_id: uuid.UUID, data: RoleDecisionIn, user: Decider, session: Database):
    return answer(lambda: service.reject(session, user, change_id, data))


@changes.post("/changes/{change_id}/cancel", response_model=RoleChangeOut, responses=CHANGE_ERRORS)
def cancel(change_id: uuid.UUID, data: RoleDecisionIn, user: Requester, session: Database):
    return answer(lambda: service.cancel(session, user, change_id, data))


router.include_router(changes)
