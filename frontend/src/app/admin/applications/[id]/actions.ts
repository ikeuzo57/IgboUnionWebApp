"use server";

import { redirect } from "next/navigation";

import { DUES_REFERENCE_MAX, PAY_METHODS, REJECT_REASON_MAX, type PayMethod } from "@/api/types";
import { REASON_REFUSED, REASON_REQUIRED } from "@/content/admin";
import { parseDollars } from "@/lib/money";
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

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Approving takes the $50 registration (required) and, if the member wishes, some Superfund and
// dues. The member and the payment are made together; the payment counts at once.
export async function approveApplication(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect("/admin/applications");
  const page = `/admin/applications/${id}`;
  const method = PAY_METHODS.find((item): item is PayMethod => item === text(form, "method"));
  const received_on = text(form, "received_on");
  const reference = text(form, "reference");
  const superfund = parseDollars(text(form, "superfund"));
  const dues = parseDollars(text(form, "dues"));
  if (form.get("registration_received") !== "on" || !method || !DAY.test(received_on) || superfund === null || dues === null || reference.length > DUES_REFERENCE_MAX) {
    redirect(`${page}?notice=paymentInvalid`);
  }
  const body = { registration_received: true, received_on, method, reference: reference || null, superfund_cents: superfund, dues_cents: dues };
  const status = await decideApplication(id, "approve", body).catch(() => 503);
  if (status === 422) redirect(`${page}?notice=paymentRefused`);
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
