"use server";

import { redirect } from "next/navigation";

import { REJECT_REASON_MAX } from "@/api/types";
import { REASON_REFUSED, REASON_REQUIRED } from "@/content/admin";
import { UUID_SHAPE } from "@/lib/portal";
import { decideApplication } from "@/services/applications";

export type RejectState = { error?: string; reason?: string };

// Where the officer goes after the API has answered. A 409 means someone else got there first.
function after(id: string, status: number, done: "approved" | "rejected"): string {
  const page = `/admin/applications/${id}`;
  if (status === 401) return `/login?next=${encodeURIComponent(page)}`;
  if (status === 200) return `${page}?notice=${done}`;
  return `${page}?notice=${status === 409 ? "changed" : "failed"}`;
}

export async function approveApplication(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  if (!UUID_SHAPE.test(id)) redirect("/admin/applications");
  const status = await decideApplication(id, "approve").catch(() => 503);
  redirect(after(id, status, "approved"));
}

export async function rejectApplication(_previous: RejectState, form: FormData): Promise<RejectState> {
  const id = String(form.get("id") ?? "");
  if (!UUID_SHAPE.test(id)) redirect("/admin/applications");
  const reason = String(form.get("reason") ?? "").trim();
  if (!reason || reason.length > REJECT_REASON_MAX) return { error: REASON_REQUIRED, reason };
  const seen_status = String(form.get("seen_status") ?? "");
  const status = await decideApplication(id, "reject", { reason, seen_status }).catch(() => 503);
  // The page's own values are fixed, so a refused request body means the reason itself.
  if (status === 422) return { error: REASON_REFUSED, reason };
  redirect(after(id, status, "rejected"));
}
