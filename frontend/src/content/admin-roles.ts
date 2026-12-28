// Wording for the User Roles pages.
import type { RoleChangeKind, RoleChangeStatus } from "@/api/types";

export const KIND_LABELS: Record<RoleChangeKind, string> = { grant: "Give an office", revoke: "Take an office away", handover: "Hand an office over" };
export const KIND_HELP: Record<RoleChangeKind, string> = {
  grant: "The person gains the office.",
  revoke: "The person loses the office.",
  handover: "The office moves from one person to another in one step.",
};
export const STATUS_LABELS: Record<RoleChangeStatus, string> = { pending: "Waiting", confirmed: "Done", rejected: "Rejected", cancelled: "Taken back", expired: "Expired" };
export const STATUS_COLOURS: Record<RoleChangeStatus, string> = {
  pending: "bg-brand-gold-soft text-brand-gold-dark",
  confirmed: "bg-brand-green-soft text-brand-green-dark",
  rejected: "bg-brand-red-soft text-brand-red",
  cancelled: "bg-gray-100 text-muted",
  expired: "bg-gray-100 text-muted",
};

// The office names as people say them.
export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Super Admin (Tech)",
  ROLE_CONFIRMER: "Role Confirmer",
  EXECUTIVE: "Executive (President, Vice President)",
  TREASURER: "Treasurer",
  SECRETARY: "Secretary",
  CONTENT_MANAGER: "Content Manager",
  ADMIN: "Admin (not used)",
  MEMBER: "Member",
};
export const roleLabel = (name: string) => ROLE_LABELS[name] ?? name;

export const ROLE_NOTICES: Record<string, { text: string; good: boolean }> = {
  requested: { text: "The request was sent. Nothing changes until someone else confirms it.", good: true },
  confirmed: { text: "Confirmed. The change is in effect now.", good: true },
  rejected: { text: "The request was rejected. Nothing was changed.", good: true },
  cancelled: { text: "The request was taken back. Nothing was changed.", good: true },
  note: { text: "Please give a reason for rejecting it.", good: false },
  own: { text: "You cannot ask for, confirm or reject a change that involves you, or one you asked for yourself.", good: false },
  changed: { text: "That is no longer possible: it was already decided, has expired, or the office was changed another way. Check the page below.", good: false },
  refused: { text: "That was not accepted. It may leave fewer than two people who can confirm changes, or the office is not one this page manages.", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};

export const FORM_ERRORS = {
  missing: "Choose what to do, the office, the person, and give a reason.",
  from: "A hand over needs the person who gives the office up, and it must be a different person.",
  reason: "The reason can be up to 500 characters, on plain text.",
  own: "You cannot ask for a change that involves you.",
  nobody: "That person cannot sign in as a member, so the office cannot be given to them yet.",
  conflict: "That is already so, or the same request is already waiting.",
  refused: "That was not accepted. It may leave fewer than two people who can confirm changes, or the office is not managed here.",
  failed: "That could not be sent. Please try again.",
} as const;

export const SEARCH_MAX = 100;
export const searchFrom = (value: string | undefined) => (value ?? "").trim().slice(0, SEARCH_MAX);
