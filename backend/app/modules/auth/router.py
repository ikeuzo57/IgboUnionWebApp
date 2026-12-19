from typing import Annotated

from fastapi import APIRouter, Depends, Response

from app.modules.auth.dependencies import CurrentUser, current_user
from app.modules.auth.schemas import MeOut

router = APIRouter(tags=["auth"])


@router.get(
    "/me",
    response_model=MeOut,
    responses={401: {"description": "Not signed in"}},
)
def me(user: Annotated[CurrentUser, Depends(current_user)], response: Response):
    # The answer is about one person, so no shared cache may keep it.
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Vary"] = "Authorization"
    return MeOut(
        id=user.id,
        email=user.email,
        roles=sorted(user.roles),
        permissions=sorted(user.permissions),
        mfa_required=user.mfa_required,
        mfa_verified=user.mfa_verified,
    )
