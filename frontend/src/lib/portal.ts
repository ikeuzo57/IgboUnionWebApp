// The sections of the officers' portal and the permissions that show each one. This only decides
// what is offered; FastAPI decides what is allowed.
export const SECTIONS = [{ href: "/admin/applications", label: "Membership Applications", any: ["members.read", "view.all"] }] as const;

export function visibleSections(permissions: string[]) {
  return SECTIONS.filter((section) => section.any.some((permission) => permissions.includes(permission)));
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
