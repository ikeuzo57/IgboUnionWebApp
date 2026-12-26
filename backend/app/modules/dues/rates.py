"""The Union's charges, in whole cents, and how a member's yearly dues are worked out.

Changing a rate is a reviewed change to this file: each obligation keeps the amount it was
created with, so earlier years never move.
"""

REGISTRATION_CENTS = 5_000  # once, to be approved
SUPERFUND_CENTS = 10_000  # once

# Monthly dues. $100 a year is $8.33 for eleven months and $8.37 for December, so the year is
# exactly $100.00; $150 a year is exactly $12.50 every month.
MONTHLY_CENTS: dict[str, tuple[int, ...]] = {
    "single": (833,) * 11 + (837,),
    "married": (1250,) * 12,
}

MARITAL_STATUSES = tuple(MONTHLY_CENTS)


def annual_cents(marital_status: str) -> int:
    return sum(MONTHLY_CENTS[marital_status])


def dues_for_year(marital_status: str, first_month: int = 1) -> int:
    """What a member owes for a year: the months from first_month (1 to 12) to December."""
    if not 1 <= first_month <= 12:
        raise ValueError("first_month must be 1 to 12")
    return sum(MONTHLY_CENTS[marital_status][first_month - 1 :])
