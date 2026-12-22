"use server";

import { redirect } from "next/navigation";

import { MARITAL_STATUSES_ALLOWED, MEMBER_STATUSES } from "@/content/admin-members";
import { UUID_SHAPE } from "@/lib/portal";
import { changeMaritalStatus, changeMemberStatus } from "@/services/admin-members";
import { MEMBER_NOTE_MAX, type MaritalStatus, type MemberStatus } from "@/api/types";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const pick = <T extends string>(allowed: readonly T[], value: string): T | null => allowed.find((item) => item === value) ?? null;

// Where an answer leads: the member's page with a notice. A missing session goes to sign in.
function finish(id: string, code: number, done: string): never {
  const page = `/admin/members/${id}`;
  if (code === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  if (code === 200) redirect(`${page}?notice=${done}`);
  const notice = code === 409 ? "changed" : code === 403 ? "own" : code === 422 ? "refused" : "failed";
  redirect(`${page}?notice=${notice}`);
}

// Marks a member inactive or active again. The reason is required and is kept out of the audit log.
export async function setMemberStatus(form: FormData): Promise<void> {
  const id = text(form, "id");
  const seen = pick<MemberStatus>(MEMBER_STATUSES, text(form, "seen_status"));
  const status = pick<MemberStatus>(MEMBER_STATUSES, text(form, "status"));
  if (!UUID_SHAPE.test(id) || !seen || !status) redirect("/admin/members");
  const note = text(form, "note");
  if (!note || note.length > MEMBER_NOTE_MAX) redirect(`/admin/members/${id}?notice=${note ? "refused" : "note"}`);
  finish(id, await changeMemberStatus(id, seen, status, note).catch(() => 503), "status");
}

// Sets or corrects a member's marital status: it decides which dues apply.
export async function setMemberMaritalStatus(form: FormData): Promise<void> {
  const id = text(form, "id");
  const marital = pick<MaritalStatus>(MARITAL_STATUSES_ALLOWED, text(form, "marital_status"));
  // Nothing recorded yet is sent as an empty answer.
  const seenText = text(form, "seen_marital_status");
  const seen = seenText ? pick<MaritalStatus>(MARITAL_STATUSES_ALLOWED, seenText) : null;
  if (!UUID_SHAPE.test(id) || !marital || (seenText && !seen)) redirect("/admin/members");
  const note = text(form, "note");
  if (!note || note.length > MEMBER_NOTE_MAX) redirect(`/admin/members/${id}?notice=${note ? "refused" : "note"}`);
  finish(id, await changeMaritalStatus(id, seen, marital, note).catch(() => 503), "marital");
}
