import re
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

# Not a full RFC check: it rejects the obvious mistakes without adding a dependency. The
# address is only stored; nothing is sent to it.
EMAIL_SHAPE = re.compile(r"^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$")
# Control characters (other than a newline or tab in the message) have no place in a form.
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

NAME_MAX = 100
EMAIL_MAX = 254
SUBJECT_MAX = 150
MESSAGE_MAX = 5000

Text = Annotated[str, StringConstraints(strip_whitespace=True)]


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
