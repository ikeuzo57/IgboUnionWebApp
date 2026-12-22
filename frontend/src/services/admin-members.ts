import type { MemberDetail, MemberPage, MaritalStatus, MemberStatus } from "@/api/types";
import type { MemberView } from "@/content/admin-members";
import { PAGE_SIZE, UUID_SHAPE } from "@/lib/portal";

import { get, post } from "./api";
import { accessToken } from "./session";

export async function listMembers(view: MemberView, search: string, page: number): Promise<MemberPage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ view, limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
  if (search) params.set("q", search);
  return get<MemberPage>("/admin/members", params, token);
}

export async function getMember(id: string): Promise<MemberDetail | null> {
  const token = await accessToken();
  if (!token || !UUID_SHAPE.test(id)) return null;
  return get<MemberDetail>(`/admin/members/${id}`, undefined, token);
}

// Each change returns the API's status code, or 401 when there is no session to act with.
export async function changeMemberStatus(id: string, seen: MemberStatus, status: MemberStatus, note: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/members/${id}/status`, token, { seen_status: seen, status, note });
}

export async function changeMaritalStatus(id: string, seen: MaritalStatus | null, marital: MaritalStatus, note: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/members/${id}/marital-status`, token, { seen_marital_status: seen, marital_status: marital, note });
}
