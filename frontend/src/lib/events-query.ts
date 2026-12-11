// Reads the visitor's filters from the address bar. Anything unexpected falls back to a
// default, so a hand-edited URL can never reach the API in a form it will reject.

export const TABS = ["upcoming", "past", "categories"] as const;
export type Tab = (typeof TABS)[number];

export const PERIODS = [
  { value: "all", label: "All Dates" },
  { value: "this_month", label: "This Month" },
  { value: "next_3_months", label: "Next 3 Months" },
  { value: "this_year", label: "This Year" },
] as const;
export type Period = (typeof PERIODS)[number]["value"];

export const PAGE_SIZE = 10;
const MAX_PAGE = 500;

export type EventsQuery = {
  tab: Tab;
  period: Period;
  category: string | null;
  q: string;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseEventsQuery(raw: RawParams): EventsQuery {
  const tab = TABS.find((t) => t === first(raw.tab)) ?? "upcoming";
  const period = PERIODS.find((p) => p.value === first(raw.period))?.value ?? "all";
  const category = first(raw.category);
  const page = Number.parseInt(first(raw.page) ?? "1", 10);
  return {
    tab,
    // Events that already ended cannot start in the next three months.
    period: tab === "past" && period === "next_3_months" ? "all" : period,
    category: category && /^[a-z0-9-]{1,50}$/.test(category) ? category : null,
    // The API rejects NUL characters, so drop them here.
    q: (first(raw.q) ?? "").replace(/\x00/g, "").trim().slice(0, 100),
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1,
  };
}

export function eventsHref(changes: Partial<EventsQuery>, base: EventsQuery | null = null): string {
  const query = { ...(base ?? {}), ...changes } as Partial<EventsQuery>;
  const params = new URLSearchParams();
  if (query.tab && query.tab !== "upcoming") params.set("tab", query.tab);
  if (query.category) params.set("category", query.category);
  if (query.period && query.period !== "all") params.set("period", query.period);
  if (query.q) params.set("q", query.q);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `/events?${text}` : "/events";
}
