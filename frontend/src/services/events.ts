import { cache } from "react";

import type { Category, EventPage, EventSummary } from "@/api/types";
import { PAGE_SIZE, type EventsQuery } from "@/lib/events-query";

// Pages run on the server and call FastAPI over the private container network.
// The address is never sent to the browser.
function apiUrl(): string {
  const url = process.env.API_INTERNAL_URL;
  if (url) return url;
  // A missing address in a deployed container would make the web server call itself.
  if (process.env.NODE_ENV === "production") throw new Error("API_INTERNAL_URL is not set");
  return "http://localhost:8000";
}
const TIMEOUT_MS = 8000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ApiError extends Error {
  constructor(readonly status: number | null) {
    super(status ? `API responded ${status}` : "API unreachable");
  }
}

async function get<T>(path: string, params?: URLSearchParams): Promise<T | null> {
  const url = `${apiUrl()}/api/v1${path}${params ? `?${params}` : ""}`;
  let response: Response;
  try {
    // Public data, but never reuse an answer: a draft that was just published must appear.
    response = await fetch(url, {
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(null);
  }
  // 422 means the id was not a valid UUID: that is not an event either.
  if (response.status === 404 || response.status === 422) return null;
  if (!response.ok) throw new ApiError(response.status);
  return (await response.json()) as T;
}

export async function listEvents(query: EventsQuery): Promise<EventPage> {
  const params = new URLSearchParams({
    when: query.tab === "past" ? "past" : "upcoming",
    limit: String(PAGE_SIZE),
    offset: String((query.page - 1) * PAGE_SIZE),
  });
  if (query.period !== "all") params.set("period", query.period);
  if (query.category) params.set("category", query.category);
  if (query.q) params.set("q", query.q);
  const page = await get<EventPage>("/events", params);
  if (!page) throw new ApiError(404);
  return page;
}

// Cached for the duration of one request, so the page and its metadata share one call.
export const getEvent = cache(async (id: string): Promise<EventSummary | null> => {
  // Anything that is not an id cannot be an event; skip the round trip.
  if (!UUID.test(id)) return null;
  return get<EventSummary>(`/events/${id}`);
});

export async function listCategories(): Promise<Category[]> {
  const categories = await get<Category[]>("/event-categories");
  if (!categories) throw new ApiError(404);
  return categories;
}
