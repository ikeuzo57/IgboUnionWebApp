"use server";

import { redirect } from "next/navigation";

import { DUES_REASON_MAX, DUES_REFERENCE_MAX, PAY_METHODS, type PayMethod } from "@/api/types";
import { parseDollars } from "@/lib/money";
import { UUID_SHAPE } from "@/lib/portal";
import { decidePayment, generateYear, recordPayment } from "@/services/admin-dues";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type PaymentFormValues = { received_on: string; method: string; reference: string; registration: string; superfund: string; dues: string };
export type PaymentFormState = { error?: string; values?: PaymentFormValues; duplicate?: boolean };

// Records a payment for a member. It stays Pending until a different officer approves it. What was
// typed comes back with any refusal, so nothing has to be typed twice.
export async function savePayment(_previous: PaymentFormState, form: FormData): Promise<PaymentFormState> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect("/admin/dues");
  const values: PaymentFormValues = {
    received_on: text(form, "received_on"),
    method: text(form, "method"),
    reference: text(form, "reference"),
    registration: text(form, "registration"),
    superfund: text(form, "superfund"),
    dues: text(form, "dues"),
  };
  const refuse = (error: string, duplicate = false): PaymentFormState => ({ error, values, duplicate });
  const method = PAY_METHODS.find((item): item is PayMethod => item === values.method);
  if (!DAY.test(values.received_on) || !method) return refuse("Choose the date it was received and how it was paid.");
  if (values.reference.length > DUES_REFERENCE_MAX) return refuse(`The reference can be up to ${DUES_REFERENCE_MAX} characters.`);
  const [registration, superfund, dues] = [values.registration, values.superfund, values.dues].map(parseDollars);
  if (registration === null || superfund === null || dues === null) return refuse("Enter amounts in dollars and cents, such as 25 or 12.50.");
  if (registration + superfund + dues <= 0) return refuse("Enter an amount to record.");
  const body = {
    received_on: values.received_on,
    method,
    reference: values.reference || null,
    registration_cents: registration,
    superfund_cents: superfund,
    dues_cents: dues,
    allow_duplicate: form.get("allow_duplicate") === "on",
  };
  const status = await recordPayment(id, body).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(`/admin/dues/${id}`)}`);
  if (status === 201) redirect(`/admin/dues/${id}?notice=recorded`);
  if (status === 409) return refuse("A payment like this may already exist (same total, with the same reference or on the same day). Check the list. To record it anyway, tick the box and save again.", true);
  if (status === 422) return refuse("Registration and the Superfund cannot be paid beyond what is still owed, and the date cannot be in the future.");
  return refuse("That could not be saved. Please try again.");
}

// Where an officer goes after deciding: back to the queue, or to the member's page.
function backTo(form: FormData): string {
  const back = text(form, "back");
  return UUID_SHAPE.test(back) ? `/admin/dues/${back}` : "/admin/dues/approvals";
}

async function decide(action: "approve" | "reject" | "reverse", form: FormData, done: string): Promise<void> {
  const id = text(form, "id");
  const back = backTo(form);
  if (!UUID_SHAPE.test(id)) redirect(back);
  let reason: string | undefined;
  if (action !== "approve") {
    reason = text(form, "reason");
    if (!reason) redirect(`${back}?notice=reason`);
    if (reason.length > DUES_REASON_MAX) redirect(`${back}?notice=refused`);
  }
  const status = await decidePayment(id, action, reason).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(back)}`);
  if (status === 200 || status === 201) redirect(`${back}?notice=${done}`);
  redirect(`${back}?notice=${status === 403 ? "own" : status === 409 ? "changed" : status === 422 ? "refused" : "failed"}`);
}

export async function approvePayment(form: FormData): Promise<void> {
  await decide("approve", form, "approved");
}

export async function rejectPayment(form: FormData): Promise<void> {
  await decide("reject", form, "rejected");
}

export async function reversePayment(form: FormData): Promise<void> {
  await decide("reverse", form, "reversalAsked");
}

export type GenerateState = { error?: string; result?: { year: number; created: number; skipped: { id: string; name: string }[] } };

// Adds the year's dues for every active member who does not have it yet.
export async function generateDues(_previous: GenerateState, form: FormData): Promise<GenerateState> {
  if (form.get("confirm") !== "on") return { error: "Please confirm that a year that is added cannot be taken back." };
  const year = Number(text(form, "year"));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { error: "Choose a year." };
  const { status, data } = await generateYear(year).catch(() => ({ status: 503, data: null }));
  if (status === 401) redirect(`/login?next=${encodeURIComponent("/admin/dues")}`);
  if (status === 422) return { error: "That year is too far ahead." };
  if (!data) return { error: "That could not be done. Please try again." };
  return {
    result: {
      year: data.year,
      created: data.created,
      skipped: data.skipped_no_marital_status.map((member) => ({ id: member.member_id, name: `${member.first_name} ${member.last_name}` })),
    },
  };
}
