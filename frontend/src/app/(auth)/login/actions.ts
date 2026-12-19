"use server";

import { redirect } from "next/navigation";

import { AUTH_UNAVAILABLE, LOGIN_BUSY, LOGIN_FIELD_ERROR, LOGIN_REFUSED } from "@/content/auth";
import { safeNext } from "@/lib/safe-next";
import { padTo } from "@/lib/timing";
import { createSupabase } from "@/lib/supabase/server";
import { destinationAfterPassword } from "@/services/session";

export type LoginState = { error?: string; email?: string };

const EMAIL_SHAPE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;

export async function signIn(_previous: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const next = safeNext(String(form.get("next") ?? ""));
  if (!EMAIL_SHAPE.test(email) || email.length > 254 || !password || password.length > 200) {
    return { error: LOGIN_FIELD_ERROR, email };
  }
  const supabase = await createSupabase();
  if (!supabase) return { error: AUTH_UNAVAILABLE, email };
  // Nothing from the form is logged. The password is never kept or echoed back.
  const startedAt = Date.now();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Refusals for an unknown address and for a wrong password take the same time.
    await padTo(startedAt);
    if (error.status === 429) return { error: LOGIN_BUSY, email };
    if (!error.status || error.status >= 500) return { error: AUTH_UNAVAILABLE, email };
    return { error: LOGIN_REFUSED, email };
  }
  const hasAuthenticator = data.user?.factors?.some((factor) => factor.status === "verified") ?? false;
  redirect(await destinationAfterPassword(data.session?.access_token, hasAuthenticator, next));
}
