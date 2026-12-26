import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    field_validator,
    model_validator,
)

from app.validation import TrimmedText, has_hidden_characters

Method = Literal["cash", "check", "zelle", "bank_transfer", "other"]
Charge = Literal["registration", "superfund", "dues"]
PaymentKind = Literal["payment", "reversal"]
PaymentStatus = Literal["pending", "approved", "rejected"]
MemberMarital = Literal["single", "married"]

REFERENCE_MAX = 60
REASON_MAX = 500
# Far more than any member pays: it only stops a slip of the keyboard becoming a record.
DUES_MAX_CENTS = 1_000_000
FIRST_YEAR = 2000
OLDEST_RECEIVED = date(2000, 1, 1)


def _plain(value: str | None) -> str | None:
    if value and has_hidden_characters(value.replace("\r", "").replace("\n", "").replace("\t", "")):
        raise ValueError("contains characters that are not allowed")
    return value or None


class _PaymentDetails(BaseModel):
    model_config = ConfigDict(extra="forbid")

    received_on: date
    method: Method
    reference: TrimmedText | None = Field(default=None, max_length=REFERENCE_MAX)

    @field_validator("reference")
    @classmethod
    def one_line(cls, value: str | None) -> str | None:
        # A check number or note: one plain line.
        if value and (has_hidden_characters(value) or any(c in value for c in "\r\n\t")):
            raise ValueError("must be one plain line")
        return value or None

    @field_validator("received_on")
    @classmethod
    def sensible_date(cls, value: date) -> date:
        if value < OLDEST_RECEIVED:
            raise ValueError("is too long ago")
        return value


class ApprovalPaymentIn(_PaymentDetails):
    """The money taken in the approval step: the $50 is required, the rest is up to the member."""

    # The officer confirms the $50 registration fee was received.
    registration_received: StrictBool
    superfund_cents: StrictInt = Field(default=0, ge=0, le=10_000)
    dues_cents: StrictInt = Field(default=0, ge=0, le=DUES_MAX_CENTS)

    @field_validator("registration_received")
    @classmethod
    def must_be_received(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("The registration fee must be received to approve")
        return value


class RecordPaymentIn(_PaymentDetails):
    registration_cents: StrictInt = Field(default=0, ge=0, le=5_000)
    superfund_cents: StrictInt = Field(default=0, ge=0, le=10_000)
    dues_cents: StrictInt = Field(default=0, ge=0, le=DUES_MAX_CENTS)
    # Set after the warning about a possible duplicate has been seen.
    allow_duplicate: StrictBool = False

    @model_validator(mode="after")
    def something_is_paid(self) -> RecordPaymentIn:
        if self.registration_cents + self.superfund_cents + self.dues_cents <= 0:
            raise ValueError("A payment must be more than nothing")
        return self


class ReasonIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: TrimmedText = Field(min_length=1, max_length=REASON_MAX)

    _reason = field_validator("reason")(_plain)


class GenerateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    year: StrictInt = Field(ge=FIRST_YEAR, le=2100)


class ChargeBalance(BaseModel):
    owed_cents: int
    paid_cents: int
    # Recorded but not yet approved by a second officer.
    pending_cents: int
    balance_cents: int


class YearRow(BaseModel):
    year: int
    owed_cents: int
    paid_cents: int
    balance_cents: int


class DuesBalance(ChargeBalance):
    # What is still owed from years before the latest one.
    carried_forward_cents: int
    # Paid beyond everything owed so far: it reduces later years.
    credit_cents: int
    years: list[YearRow]


class PaymentLineOut(BaseModel):
    charge: Charge
    amount_cents: int


class PaymentOut(BaseModel):
    id: uuid.UUID
    kind: PaymentKind
    status: PaymentStatus
    received_on: date
    method: Method | None
    reference: str | None
    reason: str | None
    # Why it was rejected, if it was.
    decision_reason: str | None
    at_approval: bool
    total_cents: int
    lines: list[PaymentLineOut]
    created_at: datetime
    decided_at: datetime | None
    reverses_id: uuid.UUID | None
    # This payment has been (or is waiting to be) taken back.
    reversed: bool
    reversal_pending: bool
    entered_by_me: bool
    can_decide: bool
    can_reverse: bool


class DuesMember(BaseModel):
    id: uuid.UUID
    member_no: str
    first_name: str
    last_name: str
    status: Literal["active", "inactive"]
    marital_status: MemberMarital | None


class MemberDues(BaseModel):
    member: DuesMember
    registration: ChargeBalance
    superfund: ChargeBalance
    dues: DuesBalance
    # Registration + Superfund + dues still owed. Dues paid ahead are shown as credit, apart.
    total_balance_cents: int
    payments: list[PaymentOut]
    can_record: bool


class DuesRow(DuesMember):
    registration_balance_cents: int
    superfund_balance_cents: int
    dues_balance_cents: int
    total_balance_cents: int
    # Dues paid ahead of what is owed so far; it never covers the Superfund or Registration.
    credit_cents: int
    pending_cents: int


class DuesPage(BaseModel):
    items: list[DuesRow]
    total: int
    limit: int
    offset: int


class ApprovalItem(BaseModel):
    id: uuid.UUID
    kind: PaymentKind
    member_id: uuid.UUID
    member_no: str
    first_name: str
    last_name: str
    received_on: date
    method: Method | None
    total_cents: int
    reason: str | None
    created_at: datetime
    entered_by_me: bool
    can_decide: bool


class ApprovalList(BaseModel):
    items: list[ApprovalItem]


class SkippedMember(BaseModel):
    member_id: uuid.UUID
    first_name: str
    last_name: str


class GenerateOut(BaseModel):
    year: int
    created: int
    skipped_no_marital_status: list[SkippedMember]


class PaymentSaved(BaseModel):
    id: uuid.UUID
    status: PaymentStatus
