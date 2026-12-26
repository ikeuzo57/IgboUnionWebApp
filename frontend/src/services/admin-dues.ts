import type { ApprovalList, DuesPage, GenerateResult, MemberDues } from "@/api/types";
import { PAGE_SIZE, UUID_SHAPE } from "@/lib/portal";

import { get, post, postFor } from "./api";
import { accessToken } from "./session";

export async function listDues(search: string, owing: boolean, page: number): Promise<DuesPage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
  if (search) params.set("q", search);
  if (owing) params.set("owing", "true");
  return get<DuesPage>("/admin/dues/members", params, token);
}

export async function getMemberDues(id: string): Promise<MemberDues | null> {
  const token = await accessToken();
  if (!token || !UUID_SHAPE.test(id)) return null;
  return get<MemberDues>(`/admin/dues/members/${id}`, undefined, token);
}

export async function getApprovals(): Promise<ApprovalList | null> {
  const token = await accessToken();
  if (!token) return null;
  return get<ApprovalList>("/admin/dues/approvals", undefined, token);
}

// Each change returns the API's status code, or 401 when there is no session to act with.
export async function recordPayment(memberId: string, body: Record<string, unknown>): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(memberId)) return 404;
  return post(`/admin/dues/members/${memberId}/payments`, token, body);
}

export async function decidePayment(paymentId: string, action: "approve" | "reject" | "reverse", reason?: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(paymentId)) return 404;
  return post(`/admin/dues/payments/${paymentId}/${action}`, token, reason === undefined ? undefined : { reason });
}

export async function generateYear(year: number): Promise<{ status: number; data: GenerateResult | null }> {
  const token = await accessToken();
  if (!token) return { status: 401, data: null };
  return postFor<GenerateResult>("/admin/dues/generate", token, { year });
}
