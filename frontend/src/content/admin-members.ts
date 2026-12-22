// Wording for the Members pages.
import type { MaritalStatus, MemberStatus } from "@/api/types";

export const MEMBER_VIEWS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All" },
] as const;
export type MemberView = (typeof MEMBER_VIEWS)[number]["value"];

export function memberViewFrom(value: string | undefined): MemberView {
  return MEMBER_VIEWS.find((view) => view.value === value)?.value ?? "active";
}

// What the search box may send: the API refuses longer text.
export const SEARCH_MAX = 100;
export const searchFrom = (value: string | undefined) => (value ?? "").trim().slice(0, SEARCH_MAX);

export const MEMBER_STATUSES: readonly MemberStatus[] = ["active", "inactive"];
export const MARITAL_STATUSES_ALLOWED: readonly MaritalStatus[] = ["single", "married"];

export const MEMBER_STATUS_LABELS: Record<MemberStatus, string> = { active: "Active", inactive: "Inactive" };
export const MEMBER_STATUS_COLOURS: Record<MemberStatus, string> = {
  active: "bg-brand-green-soft text-brand-green-dark",
  inactive: "bg-gray-100 text-muted",
};
export const MARITAL_LABELS: Record<MaritalStatus, string> = { single: "Single", married: "Married" };
export const NOT_GIVEN = "Not given";

export const MEMBER_NOTICES: Record<string, { text: string; good: boolean }> = {
  status: { text: "Status changed.", good: true },
  marital: { text: "Marital status changed.", good: true },
  changed: { text: "Someone else changed this member first. Nothing was changed; check the record below.", good: false },
  own: { text: "You cannot change your own record, or you do not have permission to change members.", good: false },
  note: { text: "Please give a reason for the change.", good: false },
  refused: { text: "That could not be saved. Check the reason (plain text, up to 500 characters).", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};

export const CHANGE_LABELS = { status: "Status changed", marital_status: "Marital status changed" } as const;
// The API serves offsets up to 10,000; deeper than this page the list is the last one it can show.
export const MEMBERS_MAX_PAGE = 10_000 / 20 + 1;
