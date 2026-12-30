import type { Me } from "@/api/types";

// Small rules the member pages share.
export const MEMBER_HOME = "/member";

// An officer: anyone who holds a permission. Their home is the dashboard.
export const OFFICER_HOME = "/admin/dashboard";
export const isOfficer = (me: Me): boolean => me.permissions.length > 0;

// A member who holds no office: the member portal is their home. An officer who is also a member
// lands on the dashboard, and the account page lists both portals.
export const isOnlyMember = (me: Me): boolean => me.roles.includes("MEMBER") && !me.mfa_required && me.permissions.length === 0;

export const initialsOf = (first: string, last: string): string => `${Array.from(first)[0] ?? ""}${Array.from(last)[0] ?? ""}`.toUpperCase() || "?";

// A percentage of the meetings held so far (0 when none was held).
export const percentOf = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// "Member since March 15, 2023", in the Union's zone.
export function memberSince(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", dateStyle: "long" }).format(new Date(iso));
}

// A date with no time, such as the day a payment was received ("2026-01-16"), shown as written.
export function dayOnly(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" }).format(new Date(Date.UTC(year, month - 1, date)));
}
