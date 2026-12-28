import type { RoleChange, RoleChangeKind, RoleChangePage, RoleList, RolePeoplePage } from "@/api/types";
import { PAGE_SIZE, UUID_SHAPE } from "@/lib/portal";

import { get, post, postFor } from "./api";
import { accessToken } from "./session";

export async function listRoles(): Promise<RoleList | null> {
  const token = await accessToken();
  if (!token) return null;
  return get<RoleList>("/admin/roles", undefined, token);
}

// Members who can sign in, found by name, member number or email.
export async function listPeople(search: string): Promise<RolePeoplePage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ limit: "50" });
  if (search) params.set("q", search);
  return get<RolePeoplePage>("/admin/roles/people", params, token);
}

// The requests still waiting, or the history of the rest.
export async function listChanges(history: boolean, page: number): Promise<RoleChangePage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
  if (history) params.set("history", "true");
  return get<RoleChangePage>("/admin/roles/changes", params, token);
}

export type ChangeBody = { kind: RoleChangeKind; role: string; target_user_id: string; from_user_id?: string; reason: string };

// Each change returns the API's status code, or 401 when there is no session to act with.
export async function requestChange(body: ChangeBody): Promise<{ status: number; data: RoleChange | null }> {
  const token = await accessToken();
  if (!token) return { status: 401, data: null };
  return postFor<RoleChange>("/admin/roles/changes", token, body);
}

export type Decision = "confirm" | "reject" | "cancel";

export async function decideChange(id: string, decision: Decision, note: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/roles/changes/${id}/${decision}`, token, note ? { note } : {});
}
