import re
import unicodedata
from calendar import monthrange
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    ValidationInfo,
    field_validator,
    model_validator,
)

from app.validation import EMAIL_MAX, EMAIL_SHAPE, has_hidden_characters
from app.validation import TrimmedText as Text

NAME_MAX = 100
PHONE_MAX = 25
NOTE_MAX = 200

PHONE_CHARACTERS = re.compile(r"^[0-9+\-().\s]+$")

HeardAbout = Literal["member", "event", "social_media", "community_group", "other"]
MaritalStatus = Literal["single", "married"]

# A leap year, so 29 February is a real birthday.
LEAP_YEAR = 2000


class NewMembershipIn(BaseModel):
    """What an applicant may send. Unknown fields are refused."""

    model_config = ConfigDict(extra="forbid")

    first_name: Text = Field(min_length=1, max_length=NAME_MAX)
    last_name: Text = Field(min_length=1, max_length=NAME_MAX)
    email: Text = Field(min_length=3, max_length=EMAIL_MAX)
    phone: Text = Field(min_length=7, max_length=PHONE_MAX)
    marital_status: MaritalStatus
    # The birthday only: the year is never asked for.
    birth_month: StrictInt = Field(ge=1, le=12)
    birth_day: StrictInt = Field(ge=1, le=31)
    # The applicant says they are 18 or older; without a year of birth it cannot be checked.
    confirmed_adult: StrictBool
    heard_about: HeardAbout
    heard_about_note: Text = Field(default="", max_length=NOTE_MAX)
    privacy_notice_accepted: StrictBool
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

    @field_validator("confirmed_adult")
    @classmethod
    def is_an_adult(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("Applicants must be 18 years or older")
        return value

    @field_validator("privacy_notice_accepted")
    @classmethod
    def privacy_notice_was_read(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("Please confirm you have read the privacy notice")
        return value

    @field_validator("birth_day")
    @classmethod
    def birthday_is_a_real_day(cls, value: int, info: ValidationInfo) -> int:
        month = info.data.get("birth_month")
        # A month that failed its own check is already reported.
        if month is not None and value > monthrange(LEAP_YEAR, month)[1]:
            raise ValueError("That day does not exist in that month")
        return value

    @model_validator(mode="after")
    def note_only_for_other(self) -> NewMembershipIn:
        if self.heard_about_note and self.heard_about != "other":
            raise ValueError("A note is only accepted with the answer 'other'")
        return self


class NewMembershipReceipt(BaseModel):
    status: str = "received"
