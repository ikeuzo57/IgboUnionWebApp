// Wording and formatting for the Audit Log page. Everything here returns plain text.
import type { AuditEntry } from "@/api/types";

export const AUDIT_PAGE_SIZE = 50;
// The API answers offsets up to 100,000; beyond that the page is the last one it can show.
export const AUDIT_MAX_PAGE = Math.floor(100_000 / AUDIT_PAGE_SIZE) + 1;

export const ACTION_LABELS: Record<string, string> = {
  "application.list": "Viewed a list of applications",
  "application.read": "Opened an application",
  "application.approve": "Approved an application",
  "application.reject": "Rejected an application",
  "event.create": "Created an event",
  "event.update": "Changed an event",
  "event.publish": "Published an event",
  "event.cancel": "Cancelled an event",
  "event.delete": "Deleted an event draft",
  "event.image.set": "Set an event picture",
  "event.image.remove": "Removed an event picture",
  "sponsor.create": "Added a sponsor",
  "sponsor.update": "Changed a sponsor",
  "sponsor.publish": "Published a sponsor",
  "sponsor.hide": "Hid a sponsor",
  "sponsor.logo.set": "Set a sponsor logo",
  "sponsor.logo.remove": "Removed a sponsor logo",
  "message.list": "Viewed a list of Contact messages",
  "message.read": "Opened a Contact message",
  "message.status": "Archived or restored a Contact message",
  "role.grant": "Granted a role",
  "role.revoke": "Revoked a role",
};

export const ACTOR_KINDS: Record<string, string> = { user: "Officer", cli: "Command line", system: "System" };

export const actionLabel = (action: string) => ACTION_LABELS[action] ?? action;
export const actorLabel = (entry: AuditEntry) => ACTOR_KINDS[entry.actor_kind] ?? entry.actor_kind;
export const shortId = (id: string) => id.slice(0, 8);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TEXT = 120;
const SHOWN_IDS = 3;

const clip = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text);
const short = (value: string) => (UUID.test(value) ? shortId(value) : value);

function plain(value: unknown): string {
  if (value === null || value === undefined) return "none";
  if (Array.isArray(value)) {
    const shown = value.slice(0, SHOWN_IDS).map((item) => clip(short(String(item))));
    return value.length <= SHOWN_IDS ? `${value.length}: ${shown.join(", ")}`.replace(/^0: $/, "none") : `${value.length} (first ${SHOWN_IDS}: ${shown.join(", ")})`;
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, inner]) => `${key} ${plain(inner)}`)
      .join(", ");
  }
  return clip(short(String(value)));
}

// An entry's details as short "name: value" lines. Text only; nothing is ever shown as HTML.
export function describeDetail(detail: Record<string, unknown> | null): string[] {
  if (!detail) return [];
  return Object.entries(detail).map(([key, value]) => `${key}: ${plain(value)}`);
}

const ACTION_SHAPE = /^[a-z][a-z_.]{0,59}$/;
const ID_SHAPE = /^[A-Za-z0-9._:-]{1,64}$/;
const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/;
const ACCOUNT_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AuditFilters = { action?: string; actor?: string; record?: string; from?: string; to?: string };

// Only well-formed values reach the API: it refuses the rest, and a refusal would look like a
// signed-out visitor. What is dropped is reported so the officer knows.
// A real calendar day: "2098-02-31" has the right shape but the API refuses it.
function realDay(value: string): boolean {
  const date = new Date(`${value}T12:00:00Z`);
  // The API only takes the years the log can hold.
  const year = date.getUTCFullYear();
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && year >= 2000 && year <= 2100;
}

// Only well-formed values reach the API: it refuses the rest, and a refusal would look like a
// signed-out visitor. What is dropped is reported so the officer knows.
export function filtersFrom(query: Record<string, string | undefined>): { filters: AuditFilters; ignored: boolean } {
  const filters: AuditFilters = {};
  let ignored = false;
  const take = (name: keyof AuditFilters, valid: (value: string) => boolean) => {
    const value = (query[name] ?? "").trim();
    if (!value) return;
    if (valid(value)) filters[name] = value;
    else ignored = true;
  };
  take("action", (value) => ACTION_SHAPE.test(value));
  take("actor", (value) => ACCOUNT_SHAPE.test(value));
  take("record", (value) => ID_SHAPE.test(value));
  take("from", (value) => DAY_SHAPE.test(value) && realDay(value));
  take("to", (value) => DAY_SHAPE.test(value) && realDay(value));
  if (filters.from && filters.to && filters.to < filters.from) {
    delete filters.to;
    ignored = true;
  }
  return { filters, ignored };
}
