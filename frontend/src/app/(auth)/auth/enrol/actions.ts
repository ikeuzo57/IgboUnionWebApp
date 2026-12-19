"use server";

import { redirect } from "next/navigation";

import { AUTH_UNAVAILABLE, CODE_SHAPE_ERROR, CODE_WRONG, SETUP_EXPIRED, LOGIN_BUSY, TOO_MANY_AUTHENTICATORS } from "@/content/auth";
import { safeNext } from "@/lib/safe-next";
import { CODE_SHAPE, MAX_AUTHENTICATORS, codeUrl } from "@/lib/second-step";
import { readSecondStep, removeAllUnfinished, removeUnfinished } from "@/lib/supabase/factors";
import { createSupabase } from "@/lib/supabase/server";

// The QR code and key are secrets. They go only to the person enrolling, in this action's answer:
// never into a URL, a log or our own storage.
export type StartState = { factorId?: string; qr?: string; key?: string; error?: string };
export type ConfirmState = { error?: string };

async function signedIn() {
  const supabase = await createSupabase();
  if (!supabase) return null;
  const step = await readSecondStep(supabase).catch(() => undefined);
  if (step === undefined) return null;
  if (step === null) redirect("/login");
  // Adding another authenticator needs the existing one first. Supabase enforces this too.
  if (step.verified.length > 0 && !step.passed) redirect(codeUrl("/account"));
  return { supabase, step };
}

export async function startEnrolment(): Promise<StartState> {
  const context = await signedIn();
  if (!context) return { error: AUTH_UNAVAILABLE };
  const { supabase, step } = context;
  if (step.verified.length >= MAX_AUTHENTICATORS) return { error: TOO_MANY_AUTHENTICATORS };
  await removeUnfinished(supabase, step.unfinished);
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "Igbo Union of Saint Louis",
    // Names must be unique for each person.
    friendlyName: `Authenticator added ${new Date().toISOString().slice(0, 19).replace("T", " ")}`,
  });
  if (error) return { error: AUTH_UNAVAILABLE };
  return { factorId: data.id, qr: data.totp.qr_code, key: data.totp.secret };
}

export async function confirmEnrolment(_previous: ConfirmState, form: FormData): Promise<ConfirmState> {
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!CODE_SHAPE.test(code)) return { error: CODE_SHAPE_ERROR };
  const context = await signedIn();
  if (!context) return { error: AUTH_UNAVAILABLE };
  const { supabase, step } = context;
  const factorId = step.unfinished.find((id) => id === form.get("factor_id"));
  // Another tab or a second press replaced the QR code that was scanned.
  if (!factorId) return { error: SETUP_EXPIRED };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: error.status === 429 ? LOGIN_BUSY : CODE_WRONG };
  await removeAllUnfinished(supabase);
  redirect(safeNext(String(form.get("next") ?? "")));
}
