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
