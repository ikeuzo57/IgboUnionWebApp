// Wording for the Dues pages.
import type { Charge, PayMethod, PaymentKind, PaymentStatus } from "@/api/types";

export const METHOD_LABELS: Record<PayMethod, string> = { cash: "Cash", check: "Check", zelle: "Zelle", bank_transfer: "Bank transfer", other: "Other" };
export const CHARGE_LABELS: Record<Charge, string> = { registration: "Registration", superfund: "Superfund", dues: "Dues" };
export const STATUS_LABELS: Record<PaymentStatus, string> = { pending: "Waiting for a second officer", approved: "Approved", rejected: "Rejected" };
export const STATUS_COLOURS: Record<PaymentStatus, string> = {
  pending: "bg-brand-gold-soft text-brand-gold-dark",
  approved: "bg-brand-green-soft text-brand-green-dark",
  rejected: "bg-gray-100 text-muted",
};
export const KIND_LABELS: Record<PaymentKind, string> = { payment: "Payment", reversal: "Reversal" };

// The registration fee is fixed; the member says where any extra goes.
export const REGISTRATION_FEE = "$50.00";
export const SUPERFUND_TOTAL = "$100.00";

export const DUES_NOTICES: Record<string, { text: string; good: boolean }> = {
  recorded: { text: "Payment recorded. It counts once a different officer approves it.", good: true },
  approved: { text: "Approved. It now counts.", good: true },
  rejected: { text: "Rejected. It does not count.", good: true },
  reversalAsked: { text: "Reversal requested. The payment still counts until a different officer approves it.", good: true },
  duplicate: { text: "A payment like this may already exist. Check the list below. To record it anyway, tick the box and save again.", good: false },
  tooMuch: { text: "Registration and the Superfund cannot be paid beyond what is still owed, and the date cannot be in the future.", good: false },
  own: { text: "A different officer has to approve what you entered. You cannot approve your own entry.", good: false },
  changed: { text: "Someone else changed this first. Nothing was changed; check below.", good: false },
  amount: { text: "Enter an amount in dollars and cents, such as 25 or 12.50, and at least one amount.", good: false },
  refused: { text: "That could not be saved. Check the date, the amounts and the reason (plain text, up to 500 characters).", good: false },
  reason: { text: "Please give a reason.", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};

export const DUES_VIEWS = [
  { value: "all", label: "Everyone" },
  { value: "owing", label: "Owes something" },
] as const;
export type DuesView = (typeof DUES_VIEWS)[number]["value"];
export const duesViewFrom = (value: string | undefined): DuesView => (value === "owing" ? "owing" : "all");

export const SEARCH_MAX = 100;
export const searchFrom = (value: string | undefined) => (value ?? "").trim().slice(0, SEARCH_MAX);
// The API serves offsets up to 10,000; deeper than this page the list is the last one it can show.
export const DUES_MAX_PAGE = 10_000 / 20 + 1;
