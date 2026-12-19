"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { codeUrl } from "@/lib/second-step";
import { SESSION_COOKIE } from "@/lib/supabase/config";
import { readSecondStep } from "@/lib/supabase/factors";
import { createSupabase } from "@/lib/supabase/server";
import { getMe } from "@/services/session";

export async function signOut(): Promise<void> {
  const supabase = await createSupabase();
  if (supabase) {
    // Ends the session everywhere. If Supabase cannot be reached the library keeps the local
    // session, which on a shared computer would leave the next person signed in. So fall back to
    // ending this browser's session on its own.
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: "local" });
  }
  // Whatever happened above, this browser must not keep a session cookie.
  const store = await cookies();
  for (const { name } of store.getAll()) if (SESSION_COOKIE.test(name)) store.delete(name);
  redirect("/");
}

export async function removeAuthenticator(form: FormData): Promise<void> {
  const supabase = await createSupabase();
  const step = supabase ? await readSecondStep(supabase).catch(() => null) : null;
  if (!supabase || !step) redirect("/account");
  // Removing needs the second step first. Supabase enforces this too.
  if (!step.passed) redirect(codeUrl("/account"));
  const factorId = step.verified.find((factor) => factor.id === form.get("factor_id"))?.id;
  if (!factorId) redirect("/account");
  if (step.verified.length === 1) {
    // An officer keeps at least one. If FastAPI cannot say who this is, assume an officer.
    const me = await getMe().catch(() => null);
    if (me?.mfa_required ?? true) redirect("/account?notice=last");
  }
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) redirect("/account?notice=failed");
  // The session must stop claiming a second step that rested on the removed authenticator. If it
  // cannot be renewed, end it rather than leave the old claim in place.
  const refreshed = await supabase.auth.refreshSession();
  if (refreshed.error) await signOut();
  redirect("/account");
}
