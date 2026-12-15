import re
import unicodedata
from datetime import UTC, date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.validation import EMAIL_MAX, EMAIL_SHAPE, has_hidden_characters
from app.validation import TrimmedText as Text

NAME_MAX = 100
PHONE_MAX = 25
NOTE_MAX = 200
MINIMUM_AGE = 18
OLDEST_BIRTH_YEAR = 1900

PHONE_CHARACTERS = re.compile(r"^[0-9+\-().\s]+$")

HeardAbout = Literal["member", "event", "social_media", "community_group", "other"]


def today() -> date:
    """The server's date. UTC, so a birthday can be a few hours off at the boundary."""
    return datetime.now(UTC).date()


def latest_birth_date(on: date) -> date:
    """The latest date of birth that is 18 or older on the given day."""
    try:
        return on.replace(year=on.year - MINIMUM_AGE)
    except ValueError:  # 29 February
        return on.replace(year=on.year - MINIMUM_AGE, day=28)


class NewMembershipIn(BaseModel):
    """What an applicant may send. Unknown fields are refused."""

    model_config = ConfigDict(extra="forbid")

    first_name: Text = Field(min_length=1, max_length=NAME_MAX)
    last_name: Text = Field(min_length=1, max_length=NAME_MAX)
    email: Text = Field(min_length=3, max_length=EMAIL_MAX)
    phone: Text = Field(min_length=7, max_length=PHONE_MAX)
    date_of_birth: date
    heard_about: HeardAbout
    heard_about_note: Text = Field(default="", max_length=NOTE_MAX)
    privacy_notice_accepted: bool
    # Hidden from people. Only a bot fills it in. Deliberately not named like a real field
    # (website, url, company), because browser autofill fills those.
    hp_check: str = Field(default="", max_length=200)

    @field_validator("first_name", "last_name", "email", "phone", "heard_about_note")
    @classmethod
    def clean_single_line(cls, value: str) -> str:
        if has_hidden_characters(value):
            raise ValueError("contains characters that are not allowed")
        return value

    @field_validator("email")
    @classmethod
    def looks_like_an_email(cls, value: str) -> str:
        if not EMAIL_SHAPE.match(value):
            raise ValueError("is not a valid email address")
        # Normalised first, so composed and decomposed forms of one address are the same.
        lowered = unicodedata.normalize("NFKC", value).lower()
        # Lower-casing can lengthen some characters, and the column holds EMAIL_MAX.
        if len(lowered) > EMAIL_MAX:
            raise ValueError("is too long")
        return lowered

    @field_validator("phone")
    @classmethod
    def looks_like_a_phone_number(cls, value: str) -> str:
        digits = sum(character.isdigit() for character in value)
        if not PHONE_CHARACTERS.match(value) or not 7 <= digits <= 15:
            raise ValueError("is not a valid phone number")
        return value

    @field_validator("date_of_birth")
    @classmethod
    def is_an_adult(cls, value: date) -> date:
        now = today()
        if value.year < OLDEST_BIRTH_YEAR or value > now:
            raise ValueError("is not a valid date of birth")
        if value > latest_birth_date(now):
            raise ValueError("Applicants must be 18 years or older")
        return value

    @field_validator("privacy_notice_accepted")
    @classmethod
    def privacy_notice_was_read(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("Please confirm you have read the privacy notice")
        return value

    @model_validator(mode="after")
    def note_only_for_other(self) -> NewMembershipIn:
        if self.heard_about_note and self.heard_about != "other":
            raise ValueError("A note is only accepted with the answer 'other'")
        return self


class NewMembershipReceipt(BaseModel):
    status: str = "received"
