import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

# What the list can be narrowed to. "all" is every message, archived ones included.
ListView = Literal["new", "read", "archived", "all"]
MessageStatus = Literal["new", "read", "archived"]


class MessageSummary(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    subject: str
    status: MessageStatus
    created_at: datetime


class MessagePage(BaseModel):
    items: list[MessageSummary]
    total: int
    limit: int
    offset: int


class MessageDetail(MessageSummary):
    """The full text, to be shown as plain text only."""

    message: str


class MessageCounts(BaseModel):
    new: int


class StatusIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: MessageStatus
    # The status on the officer's screen. If it has changed since, nothing is done.
    seen_status: MessageStatus


class StatusOut(BaseModel):
    status: MessageStatus
