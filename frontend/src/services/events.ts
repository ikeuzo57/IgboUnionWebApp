import { cache } from "react";

import type { Category, EventPage, EventSummary } from "@/api/types";
import { PAGE_SIZE, type EventsQuery } from "@/lib/events-query";
import { ApiError, get } from "@/services/api";

export { ApiError };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The next few events for the Home page.
export async function listUpcomingEvents(limit: number): Promise<EventSummary[]> {
  const page = await get<EventPage>("/events", new URLSearchParams({ when: "upcoming", limit: String(limit) }));
  if (!page) throw new ApiError(404);
  return page.items;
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
