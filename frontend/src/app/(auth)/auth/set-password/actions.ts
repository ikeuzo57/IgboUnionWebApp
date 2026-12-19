"use server";

import { redirect } from "next/navigation";

import { AUTH_UNAVAILABLE } from "@/content/auth";
import { passwordProblem } from "@/lib/password";
import { codeUrl } from "@/lib/second-step";
import { createSupabase } from "@/lib/supabase/server";
import { destinationAfterPassword } from "@/services/session";

export type PasswordState = { error?: string };

export async function setPassword(_previous: PasswordState, form: FormData): Promise<PasswordState> {
  const password = String(form.get("password") ?? "");
  const problem = passwordProblem(password, String(form.get("confirm") ?? ""));
  if (problem) return { error: problem };
  const supabase = await createSupabase();
  if (!supabase) return { error: AUTH_UNAVAILABLE };
  // Only someone with a signed-in session (from the invitation or reset link) gets this far.
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  const { data: updated, error } = await supabase.auth.updateUser({ password });
  if (error) {
    // Supabase only lets someone with an authenticator change their password after its code.
    if (error.code === "insufficient_aal") redirect(codeUrl("/auth/set-password"));
    // Supabase can refuse a password it knows to be weak or the same as the current one.
    if (error.status && error.status < 500) return { error: "Please choose a different, stronger password." };
    return { error: AUTH_UNAVAILABLE };
  }
  const { data: session } = await supabase.auth.getSession();
  const hasAuthenticator = updated.user?.factors?.some((factor) => factor.status === "verified") ?? false;
  if (hasAuthenticator && data.claims.aal === "aal2") redirect("/account");
  redirect(await destinationAfterPassword(session.session?.access_token, hasAuthenticator, "/account"));
}
