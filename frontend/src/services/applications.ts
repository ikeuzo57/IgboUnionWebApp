import type { ApplicationDetail, ApplicationPage } from "@/api/types";
import { PAGE_SIZE, UUID_SHAPE, type View } from "@/lib/portal";

import { get, post } from "./api";
import { accessToken } from "./session";

export async function listApplications(view: View, page: number): Promise<ApplicationPage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ view, limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
  return get<ApplicationPage>("/admin/applications", params, token);
}

export async function getApplication(id: string): Promise<ApplicationDetail | null> {
  const token = await accessToken();
  if (!token || !UUID_SHAPE.test(id)) return null;
  return get<ApplicationDetail>(`/admin/applications/${id}`, undefined, token);
}

// Returns the API's status code, or 401 when there is no session to act with.
export async function decideApplication(id: string, decision: "approve" | "reject", body?: unknown): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/applications/${id}/${decision}`, token, body);
}
