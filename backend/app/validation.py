"""Input rules shared by the public forms."""

import re
import unicodedata
from typing import Annotated

from pydantic import StringConstraints

# Not a full RFC check: it rejects the obvious mistakes without adding a dependency. The
# address is only stored; nothing is sent to it.
EMAIL_SHAPE = re.compile(r"^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$")
# Control characters (other than a newline or tab in a long text) have no place in a form.
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

EMAIL_MAX = 254

# Format, control, private-use and surrogate characters: invisible or direction-flipping, so
# they can disguise a name on a review screen. Letters and marks from every script are fine.
HIDDEN_CATEGORIES = {"Cf", "Cc", "Co", "Cs"}


def has_hidden_characters(value: str) -> bool:
    return any(unicodedata.category(character) in HIDDEN_CATEGORIES for character in value)


TrimmedText = Annotated[str, StringConstraints(strip_whitespace=True)]
