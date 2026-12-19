"use server";

import { redirect } from "next/navigation";

import { AUTH_UNAVAILABLE, CODE_SHAPE_ERROR, CODE_WRONG, LOGIN_BUSY } from "@/content/auth";
import { safeNext } from "@/lib/safe-next";
import { CODE_SHAPE } from "@/lib/second-step";
import { readSecondStep, removeAllUnfinished } from "@/lib/supabase/factors";
import { createSupabase } from "@/lib/supabase/server";

export type CodeState = { error?: string };

export async function verifyCode(_previous: CodeState, form: FormData): Promise<CodeState> {
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!CODE_SHAPE.test(code)) return { error: CODE_SHAPE_ERROR };
  const supabase = await createSupabase();
  if (!supabase) return { error: AUTH_UNAVAILABLE };
  const step = await readSecondStep(supabase).catch(() => undefined);
  if (step === undefined) return { error: AUTH_UNAVAILABLE };
  if (step === null) redirect("/login");
  // Only one of the person's own, confirmed authenticators can be used here.
  const factorId = step.verified.find((factor) => factor.id === form.get("factor_id"))?.id;
  if (!factorId) return { error: CODE_WRONG };
  // The code is never logged. Success upgrades the session and rewrites its cookies.
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: error.status === 429 ? LOGIN_BUSY : CODE_WRONG };
  await removeAllUnfinished(supabase);
  redirect(safeNext(String(form.get("next") ?? "")));
}
