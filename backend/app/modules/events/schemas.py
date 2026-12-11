import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    code: str
    name: str


class EventOut(BaseModel):
    """Public fields only. Anything added here is visible to anonymous visitors."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str
    location: str
    starts_at: datetime
    ends_at: datetime
    image_path: str | None
    categories: list[CategoryOut]


class EventPage(BaseModel):
    items: list[EventOut]
    total: int
    limit: int
    offset: int
