"use server";

import { redirect } from "next/navigation";

import { AUTH_UNAVAILABLE } from "@/content/auth";
import { passwordProblem } from "@/lib/password";
import { createSupabase } from "@/lib/supabase/server";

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
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    // Supabase can refuse a password it knows to be weak or the same as the current one.
    if (error.status && error.status < 500) return { error: "Please choose a different, stronger password." };
    return { error: AUTH_UNAVAILABLE };
  }
  redirect("/account");
}
