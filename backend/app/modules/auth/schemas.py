import uuid

from pydantic import BaseModel


class MeOut(BaseModel):
    """Who the signed-in person is and what they may do. Nothing else about them."""

    id: uuid.UUID
    email: str | None
    roles: list[str]
    permissions: list[str]
    # An officer must pass a second factor before any permission is honoured.
    mfa_required: bool
    mfa_verified: bool
