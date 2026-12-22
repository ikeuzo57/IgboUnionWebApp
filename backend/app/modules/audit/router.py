import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.modules.audit import service
from app.modules.audit.schemas import AuditActions, AuditPage
from app.modules.auth.dependencies import CurrentUser, require_permission

PAGE_SIZE = 50
# Days outside these are never in the log, and the limits keep date arithmetic far from overflow.
FIRST_DAY = date(2000, 1, 1)
LAST_DAY = date(2100, 12, 31)
MAX_PAGE_SIZE = 50

# Reading only: the log has no way in through the API.
router = APIRouter(
    prefix="/admin/audit",
    tags=["audit log"],
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}},
)

Reader = Annotated[CurrentUser, Depends(require_permission(service.READ_PERMISSION))]
Database = Annotated[Session, Depends(get_session)]


@router.get("", response_model=AuditPage)
def list_entries(
    _user: Reader,
    session: Database,
    action: Annotated[str | None, Query(pattern=r"^[a-z][a-z_.]{0,59}$")] = None,
    actor_id: uuid.UUID | None = None,
    target_id: Annotated[
        str | None, Query(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._:-]+$")
    ] = None,
    date_from: Annotated[date | None, Query(ge=FIRST_DAY, le=LAST_DAY)] = None,
    date_to: Annotated[date | None, Query(ge=FIRST_DAY, le=LAST_DAY)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
):
    try:
        return service.list_entries(
            session,
            action=action,
            actor_id=actor_id,
            target_id=target_id,
            date_from=date_from,
            date_to=date_to,
            limit=limit,
            offset=offset,
        )
    except service.BadRange:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="The last day is before the first"
        ) from None


@router.get("/actions", response_model=AuditActions)
def list_actions(_user: Reader, session: Database):
    return service.list_actions(session)
