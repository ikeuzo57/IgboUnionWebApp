import type { ApplicationDetail, ApplicationPage, Me } from "@/api/types";
import { PAGE_SIZE, UUID_SHAPE, type View } from "@/lib/portal";
import { codeUrl } from "@/lib/second-step";
import { redirect } from "next/navigation";

import { get, post } from "./api";
import { accessToken, getMe } from "./session";

// Who is using the portal. Someone signed out signs in first; an officer who has not passed the
// second step does that first (the code page sends them to set it up if they never have).
export async function portalUser(next: string): Promise<Me> {
  const me = await getMe();
  if (!me) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (me.mfa_required && !me.mfa_verified) redirect(codeUrl(next));
  return me;
}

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
