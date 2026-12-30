// Wording for the member portal.
export const HOW_TO_PAY =
  "To pay your dues, contact the Treasurer. An officer records your payment and a second officer approves it, so it can take a few days to appear here.";

export const NOT_A_MEMBER_TITLE = "This account is not linked to an active member record";
export const NOT_A_MEMBER_TEXT =
  "The member pages are for approved, active members whose sign-in has been linked to their membership. If you think you should have access, contact a Union officer.";

export const DUES_LABELS = { current: "Current", due: "Balance due", none: "Nothing charged yet" } as const;
export const PAYMENT_LABELS = { approved: "Paid", pending: "Awaiting approval", reversed: "Reversed" } as const;
export const CHARGE_LABELS = { registration: "Registration", superfund: "Superfund", dues: "Dues" } as const;
export const METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  check: "Check",
  zelle: "Zelle",
  bank_transfer: "Bank transfer",
  other: "Other",
};
export const STATUS_LABELS = { present: "Present", excused: "Excused", absent: "Absent" } as const;

export const ATTENDANCE_NOTE = "Attendance is counted out of the Union's 10 meetings a year.";
