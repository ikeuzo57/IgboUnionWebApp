from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.validation import CONTROL, EMAIL_MAX, EMAIL_SHAPE
from app.validation import TrimmedText as Text

NAME_MAX = 100
SUBJECT_MAX = 150
MESSAGE_MAX = 5000


class ContactIn(BaseModel):
    """What the visitor may send. Unknown fields are refused."""

    model_config = ConfigDict(extra="forbid")

    name: Text = Field(min_length=1, max_length=NAME_MAX)
    email: Text = Field(min_length=3, max_length=EMAIL_MAX)
    subject: Text = Field(min_length=1, max_length=SUBJECT_MAX)
    message: Text = Field(min_length=1, max_length=MESSAGE_MAX)
    # Hidden from people. Only a bot fills it in. Deliberately not named like a real field
    # (website, url, company), because browser autofill fills those.
    hp_check: str = Field(default="", max_length=200)

    @field_validator("name", "email", "subject", "message")
    @classmethod
    def no_control_characters(cls, value: str) -> str:
        if CONTROL.search(value):
            raise ValueError("contains characters that are not allowed")
        return value

    @field_validator("name", "email", "subject")
    @classmethod
    def single_line(cls, value: str) -> str:
        if "\n" in value or "\r" in value:
            raise ValueError("must be on one line")
        return value

    @field_validator("email")
    @classmethod
    def looks_like_an_email(cls, value: str) -> str:
        if not EMAIL_SHAPE.match(value):
            raise ValueError("is not a valid email address")
        lowered = value.lower()
        # Lower-casing can lengthen some characters, and the column holds EMAIL_MAX.
        if len(lowered) > EMAIL_MAX:
            raise ValueError("is too long")
        return lowered


class ContactReceipt(BaseModel):
    status: str = "received"
