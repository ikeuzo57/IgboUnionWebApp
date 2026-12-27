import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db import get_session
from app.limits import SizeLimitedRoute
from app.modules.attendance import service
from app.modules.attendance.schemas import (
    CancelIn,
    CorrectIn,
    CorrectionSaved,
    MeetingDetail,
    MeetingIn,
    MeetingList,
    MeetingSummary,
    MemberAttendance,
    MemberCountsPage,
    RegisterIn,
    RegisterSaved,
)
from app.modules.auth.dependencies import CurrentUser, require_any_permission, require_permission

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
SEARCH_MAX = 100
MAX_OFFSET = 10_000

router = APIRouter(
    prefix="/admin/attendance",
    tags=["attendance"],
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not allowed"}},
)
# Reading has no request body, so only the routes that change something limit its size.
changes = APIRouter(route_class=SizeLimitedRoute)

Reader = Annotated[CurrentUser, Depends(require_any_permission(*service.READ_PERMISSIONS))]
Manager = Annotated[CurrentUser, Depends(require_permission(service.MANAGE_PERMISSION))]
Database = Annotated[Session, Depends(get_session)]
Year = Annotated[int | None, Query()]

NOT_FOUND = {404: {"description": "No such meeting or member"}}
CHANGE_ERRORS = {**NOT_FOUND, 409: {"description": "Changed by someone else, or not allowed now"}}


def answer(change: Callable[[], object]):
    try:
        return change()
    except service.NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Not found") from None
    except service.BadYear:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Not accepted") from None
    except service.Conflict:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Conflict") from None


@router.get("/meetings", response_model=MeetingList)
def list_meetings(user: Reader, session: Database, year: Year = None):
    return answer(lambda: service.list_meetings(session, user, year))


@router.get("/meetings/{meeting_id}", response_model=MeetingDetail, responses=NOT_FOUND)
def read_meeting(meeting_id: uuid.UUID, user: Reader, session: Database):
    return answer(lambda: service.read_meeting(session, user, meeting_id))


@router.get("/members", response_model=MemberCountsPage)
def list_members(
    user: Reader,
    session: Database,
    year: Year = None,
    q: Annotated[str | None, Query(max_length=SEARCH_MAX)] = None,
    below: Annotated[int | None, Query(ge=0, le=100)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = PAGE_SIZE,
    offset: Annotated[int, Query(ge=0, le=MAX_OFFSET)] = 0,
):
    return answer(
        lambda: service.list_members(
            session, user, year, (q or "").strip() or None, below, limit, offset
        )
    )


@router.get("/members/{member_id}", response_model=MemberAttendance, responses=NOT_FOUND)
def read_member(member_id: uuid.UUID, user: Reader, session: Database, year: Year = None):
    return answer(lambda: service.read_member(session, user, member_id, year))


@changes.post("/meetings", response_model=MeetingSummary, status_code=status.HTTP_201_CREATED)
def create_meeting(data: MeetingIn, user: Manager, session: Database):
    return service.create_meeting(session, user, data)


@changes.post("/meetings/{meeting_id}", response_model=MeetingDetail, responses=CHANGE_ERRORS)
def update_meeting(meeting_id: uuid.UUID, data: MeetingIn, user: Manager, session: Database):
    return answer(lambda: service.update_meeting(session, user, meeting_id, data))


@changes.post(
    "/meetings/{meeting_id}/cancel", response_model=MeetingDetail, responses=CHANGE_ERRORS
)
def cancel_meeting(meeting_id: uuid.UUID, data: CancelIn, user: Manager, session: Database):
    return answer(lambda: service.cancel_meeting(session, user, meeting_id, data.reason))


@changes.post(
    "/meetings/{meeting_id}/register", response_model=RegisterSaved, responses=CHANGE_ERRORS
)
def save_register(meeting_id: uuid.UUID, data: RegisterIn, user: Manager, session: Database):
    return answer(lambda: service.save_register(session, user, meeting_id, data))


@changes.post(
    "/meetings/{meeting_id}/members/{member_id}/correct",
    response_model=CorrectionSaved,
    responses=CHANGE_ERRORS,
)
def correct(
    meeting_id: uuid.UUID, member_id: uuid.UUID, data: CorrectIn, user: Manager, session: Database
):
    return answer(
        lambda: service.correct(
            session,
            user,
            meeting_id,
            member_id,
            data.seen_status,
            data.new_status,
            data.reason,
        )
    )


router.include_router(changes)
