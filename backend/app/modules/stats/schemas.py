from pydantic import BaseModel


class PublicStats(BaseModel):
    """A count is null when nothing has recorded it yet; pages leave that tile out."""

    events_this_year: int
    members: int | None
    newsletters: int | None
    programs: int | None
    sponsors: int | None
