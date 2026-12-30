// The sections of the officers' portal and the permissions that show each one. This only decides
// what is offered; FastAPI decides what is allowed.
export const SECTIONS = [
  // Every officer lands here: the totals are read out to members. An officer is anyone who holds a
  // permission, so the empty list below means "any".
  { href: "/admin/dashboard", label: "Dashboard", any: [] as string[] },
  { href: "/admin/applications", label: "Membership Applications", any: ["members.read", "view.all"] },
  { href: "/admin/members", label: "Members", any: ["members.read", "view.all"] },
  { href: "/admin/dues", label: "Dues", any: ["dues.manage", "view.all"] },
  { href: "/admin/attendance", label: "Attendance", any: ["attendance.manage", "view.all"] },
  { href: "/admin/events", label: "Events Management", any: ["content.manage", "view.all"] },
  { href: "/admin/gallery", label: "Gallery Management", any: ["content.manage", "view.all"] },
  { href: "/admin/images", label: "Images", any: ["content.manage", "view.all"] },
  { href: "/admin/sponsors", label: "Advertising & Sponsors", any: ["content.manage", "view.all"] },
  // Private messages from the public: only those who may manage them are offered the inbox.
  { href: "/admin/messages", label: "Contact Messages", any: ["messages.manage"] },
  // Who holds which office: Tech asks for changes, the President and Vice President confirm them.
  { href: "/admin/roles", label: "User Roles", any: ["roles.manage", "roles.confirm"] },
  // Who did what, across the platform: Tech and the President as second Super Admin.
  { href: "/admin/audit", label: "Audit Log", any: ["audit.read"] },
] as const;

export function visibleSections(permissions: string[]) {
  return SECTIONS.filter((section) => (section.any.length === 0 ? permissions.length > 0 : section.any.some((permission) => permissions.includes(permission))));
}

// Whether this person is offered the section at this address.
export function canOpen(permissions: string[], href: string): boolean {
  return visibleSections(permissions).some((section) => section.href === href);
}

export const EVENT_VIEWS = [
  { value: "upcoming", label: "Upcoming" },
  { value: "past", label: "Past" },
  { value: "drafts", label: "Drafts" },
  { value: "cancelled", label: "Cancelled" },
  { value: "all", label: "All" },
] as const;
export type EventView = (typeof EVENT_VIEWS)[number]["value"];

export function eventViewFrom(value: string | undefined): EventView {
  return EVENT_VIEWS.find((view) => view.value === value)?.value ?? "upcoming";
}

export const VIEWS = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
] as const;
export type View = (typeof VIEWS)[number]["value"];

export function viewFrom(value: string | undefined): View {
  return VIEWS.find((view) => view.value === value)?.value ?? "pending";
}

export const PAGE_SIZE = 20;

export function pageFrom(value: string | undefined): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= 5000 ? page : 1;
}

// Checked before an id is put into the address of an API request.
export const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
