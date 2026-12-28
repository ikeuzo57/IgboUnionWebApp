"use server";

import { redirect } from "next/navigation";

import { ROLE_CHANGE_KINDS, ROLE_NAME_MAX, ROLE_TEXT_MAX, type RoleChangeKind } from "@/api/types";
import { FORM_ERRORS } from "@/content/admin-roles";
import { UUID_SHAPE } from "@/lib/portal";
import { decideChange, requestChange, type Decision } from "@/services/admin-roles";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const SECTION = "/admin/roles";
const ROLE_SHAPE = /^[A-Z_]+$/;
// Line breaks and tabs are fine in a reason; other control characters are not.
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/;
const kindOf = (value: string) => ROLE_CHANGE_KINDS.find((item): item is RoleChangeKind => item === value);

export type ChangeFormValues = { kind: string; role: string; person: string; from: string; reason: string };
export type ChangeFormState = { error?: string; values?: ChangeFormValues };

// Asks for an office to be given, taken away or handed over. What was typed comes back with any error.
export async function requestChangeAction(_previous: ChangeFormState, form: FormData): Promise<ChangeFormState> {
  const values: ChangeFormValues = { kind: text(form, "kind"), role: text(form, "role"), person: text(form, "person"), from: text(form, "from"), reason: text(form, "reason") };
  const refuse = (error: string): ChangeFormState => ({ error, values });
  const kind = kindOf(values.kind);
  if (!kind || !values.role || !values.person || !values.reason) return refuse(FORM_ERRORS.missing);
  if (!ROLE_SHAPE.test(values.role) || values.role.length > ROLE_NAME_MAX || !UUID_SHAPE.test(values.person)) return refuse(FORM_ERRORS.missing);
  if (values.reason.length > ROLE_TEXT_MAX || HIDDEN.test(values.reason)) return refuse(FORM_ERRORS.reason);
  const handover = kind === "handover";
  // Only a hand over names a second person; anything typed into that field otherwise is ignored.
  if (handover && (!UUID_SHAPE.test(values.from) || values.from === values.person)) return refuse(FORM_ERRORS.from);
  const body = { kind, role: values.role, target_user_id: values.person, reason: values.reason, ...(handover ? { from_user_id: values.from } : {}) };
  const { status } = await requestChange(body).catch(() => ({ status: 503, data: null }));
  if (status === 401) redirect(`/login?next=${encodeURIComponent(`${SECTION}/new`)}`);
  if (status === 201) redirect(`${SECTION}?notice=requested`);
  if (status === 403) return refuse(FORM_ERRORS.own);
  if (status === 404) return refuse(FORM_ERRORS.nobody);
  if (status === 409) return refuse(FORM_ERRORS.conflict);
  return refuse(status === 422 ? FORM_ERRORS.refused : FORM_ERRORS.failed);
}

const DONE: Record<Decision, string> = { confirm: "confirmed", reject: "rejected", cancel: "cancelled" };
const decisionOf = (value: string): Decision | undefined => (["confirm", "reject", "cancel"] as const).find((item) => item === value);

// Confirms, rejects or takes back a request. Rejecting needs a note.
export async function decideAction(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const decision = decisionOf(text(form, "decision"));
  if (!decision) redirect(`${SECTION}?notice=refused`);
  const note = text(form, "note");
  if (decision === "reject" && !note) redirect(`${SECTION}?notice=note`);
  if (note.length > ROLE_TEXT_MAX || HIDDEN.test(note)) redirect(`${SECTION}?notice=refused`);
  const status = await decideChange(id, decision, note).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  if (status === 200) redirect(`${SECTION}?notice=${DONE[decision]}`);
  redirect(`${SECTION}?notice=${status === 403 ? "own" : status === 409 || status === 404 ? "changed" : status === 422 ? "refused" : "failed"}`);
}
