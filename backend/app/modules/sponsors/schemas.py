import ipaddress
import uuid
from datetime import date, datetime
from urllib.parse import urlsplit

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules.media.schemas import MediaImage, PublicPicture
from app.validation import TrimmedText, has_hidden_characters

NAME_MAX = 100
TAGLINE_MAX = 150
WEBSITE_MAX = 300
ORDER_MAX = 999


class SponsorBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    tagline: str | None
    website_url: str | None
    logo_path: str | None


class SponsorOut(SponsorBase):
    """Public fields only. Anything added here is visible to anonymous visitors."""

    # The published logo from the image library; logo_path is only for older entries.
    logo: PublicPicture | None = None


class AdminSponsor(SponsorBase):
    id: uuid.UUID
    is_published: bool
    sort_order: int
    starts_on: date | None
    ends_on: date | None
    # Whether the public can see it today.
    showing: bool


class AdminSponsorDetail(AdminSponsor):
    # The logo chosen from the image library, if any (it replaces logo_path).
    picture: MediaImage | None
    version: datetime
    can_manage: bool


class AdminSponsorList(BaseModel):
    items: list[AdminSponsor]


def _is_ip_address(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return False
    return True


def _bad_port(parts) -> bool:
    try:
        _ = parts.port
    except ValueError:
        return True
    return False


class SponsorIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: TrimmedText = Field(min_length=1, max_length=NAME_MAX)
    tagline: TrimmedText | None = Field(default=None, max_length=TAGLINE_MAX)
    website_url: TrimmedText | None = Field(default=None, max_length=WEBSITE_MAX)
    sort_order: int = Field(default=100, ge=1, le=ORDER_MAX)
    starts_on: date | None = None
    ends_on: date | None = None

    @field_validator("name", "tagline", "website_url")
    @classmethod
    def clean(cls, value: str | None) -> str | None:
        if value and has_hidden_characters(value):
            raise ValueError("contains characters that are not allowed")
        return value or None

    @field_validator("website_url")
    @classmethod
    def plain_https_address(cls, value: str | None) -> str | None:
        """Only an ordinary web address, so the link on the Home page cannot run code."""
        if value is None:
            return None
        parts = urlsplit(value)
        host = parts.hostname or ""
        if (
            not value.startswith("https://")
            or any(character.isspace() or character == "\\" for character in value)
            # "name@host" can make one site look like another.
            or "@" in parts.netloc
            or "." not in host
            # Letters that look like others (a Cyrillic "a" for a Latin one) make a lookalike
            # site, and "xn--" is how such a name is written in plain letters.
            or not host.isascii()
            or any(label.startswith("xn--") for label in host.split("."))
            or _is_ip_address(host)
            or _bad_port(parts)
        ):
            raise ValueError("must be a web address starting with https://")
        return value

    @model_validator(mode="after")
    def ends_after_start(self) -> SponsorIn:
        if self.starts_on and self.ends_on and self.ends_on < self.starts_on:
            raise ValueError("The last day cannot be before the first")
        return self


class SponsorUpdateIn(SponsorIn):
    version: AwareDatetime


class SponsorVersionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: AwareDatetime


class LogoIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: AwareDatetime
    asset_id: uuid.UUID


class SponsorSaved(BaseModel):
    id: uuid.UUID
    # The new version, so a logo can be added straight after saving the text.
    version: AwareDatetime | None = None
