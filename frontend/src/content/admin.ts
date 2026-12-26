// Wording for the officers' portal.
import type { ApplicationStatus } from "@/api/types";

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  submitted: "Pending",
  in_review: "Pending",
  needs_info: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

export const STATUS_COLOURS: Record<ApplicationStatus, string> = {
  submitted: "bg-brand-gold-soft text-brand-gold-dark",
  in_review: "bg-brand-gold-soft text-brand-gold-dark",
  needs_info: "bg-brand-gold-soft text-brand-gold-dark",
  approved: "bg-brand-green-soft text-brand-green-dark",
  rejected: "bg-brand-red-soft text-brand-red",
  withdrawn: "bg-gray-100 text-muted",
};

export const MATCH_LABELS = { email: "email address", phone: "phone number", name: "name" } as const;

export const NOTICES: Record<string, { text: string; good: boolean }> = {
  approved: { text: "Application approved. Nobody has been emailed: invitations are not sent yet.", good: true },
  rejected: { text: "Application rejected. Nobody has been emailed.", good: true },
  paymentInvalid: { text: "Nothing was approved. Tick that the $50 registration was received, choose the date and how it was paid, and enter any Superfund or dues as dollars and cents.", good: false },
  paymentRefused: { text: "Nothing was approved. Check the payment: the date cannot be in the future, the Superfund cannot be more than $100, and the amounts must be plain numbers.", good: false },
  changed: { text: "Someone else decided this application first. Nothing was changed; check it below.", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};

export const REASON_REQUIRED = "Give a reason, up to 500 characters.";
export const REASON_REFUSED = "The reason has characters that cannot be saved. Type it again as plain text.";
