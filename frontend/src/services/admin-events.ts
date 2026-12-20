import type { AdminEventDetail, AdminEventPage, Category, EventInput, EventSaved } from "@/api/types";
import { PAGE_SIZE, UUID_SHAPE, type EventView } from "@/lib/portal";

import { get, post, postFor, upload } from "./api";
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

// Each returns the API's status code, or 401 when there is no session to act with. Saving also
// returns what was saved, whose version the next change needs.
type Saved = { status: number; data: EventSaved | null };
const SIGNED_OUT: Saved = { status: 401, data: null };
const MISSING: Saved = { status: 404, data: null };

export async function createEvent(event: EventInput): Promise<Saved> {
  const token = await accessToken();
  return token ? postFor<EventSaved>("/admin/events", token, event) : SIGNED_OUT;
}

export async function updateEvent(id: string, event: EventInput & { version: string }): Promise<Saved> {
  const token = await accessToken();
  if (!token) return SIGNED_OUT;
  return UUID_SHAPE.test(id) ? postFor<EventSaved>(`/admin/events/${id}`, token, event) : MISSING;
}

export async function uploadEventImage(id: string, version: string, file: Blob): Promise<Saved> {
  const token = await accessToken();
  if (!token) return SIGNED_OUT;
  if (!UUID_SHAPE.test(id)) return MISSING;
  return upload<EventSaved>(`/admin/events/${id}/image?${new URLSearchParams({ version })}`, token, file);
}

export async function changeEvent(id: string, action: "publish" | "cancel" | "delete" | "image/delete", version: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/events/${id}/${action}`, token, { version });
}
