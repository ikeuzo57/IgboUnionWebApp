import type { AdminEventDetail, AdminEventPage, Category, EventInput } from "@/api/types";
import { PAGE_SIZE, UUID_SHAPE, type EventView } from "@/lib/portal";

import { get, post } from "./api";
import { accessToken } from "./session";

export async function listAdminEvents(view: EventView, page: number): Promise<AdminEventPage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ view, limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
  return get<AdminEventPage>("/admin/events", params, token);
}

export async function getAdminEvent(id: string): Promise<AdminEventDetail | null> {
  const token = await accessToken();
  if (!token || !UUID_SHAPE.test(id)) return null;
  return get<AdminEventDetail>(`/admin/events/${id}`, undefined, token);
}

export async function getEventCategories(): Promise<Category[]> {
  return (await get<Category[]>("/event-categories")) ?? [];
}

// Each returns the API's status code, or 401 when there is no session to act with.
export async function createEvent(event: EventInput): Promise<number> {
  const token = await accessToken();
  return token ? post("/admin/events", token, event) : 401;
}

export async function changeEvent(id: string, action: "update" | "publish" | "cancel" | "delete", body: unknown): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(action === "update" ? `/admin/events/${id}` : `/admin/events/${id}/${action}`, token, body);
}
