// Mirrors the backend contract in openapi.json. tests/contract.test.ts fails if they drift.

export type Category = {
  code: string;
  name: string;
};

export type EventSummary = {
  id: string;
  title: string;
  description: string;
  location: string;
  starts_at: string;
  ends_at: string;
  image_path: string | null;
  categories: Category[];
};

export type EventPage = {
  items: EventSummary[];
  total: number;
  limit: number;
  offset: number;
};

// A count is null until something records it; pages leave that tile out.
export type PublicStats = {
  events_this_year: number;
  members: number | null;
  newsletters: number | null;
  programs: number | null;
  sponsors: number | null;
};

// Field lists are checked against the contract and the types above.
export const CATEGORY_FIELDS = ["code", "name"] as const satisfies (keyof Category)[];
export const EVENT_FIELDS = [
  "id",
  "title",
  "description",
  "location",
  "starts_at",
  "ends_at",
  "image_path",
  "categories",
] as const satisfies (keyof EventSummary)[];
export const EVENT_PAGE_FIELDS = [
  "items",
  "total",
  "limit",
  "offset",
] as const satisfies (keyof EventPage)[];
export const PUBLIC_STATS_FIELDS = [
  "events_this_year",
  "members",
  "newsletters",
  "programs",
  "sponsors",
] as const satisfies (keyof PublicStats)[];
