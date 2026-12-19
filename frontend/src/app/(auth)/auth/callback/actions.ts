"use server";

import { redirect } from "next/navigation";

import { createSupabase } from "@/lib/supabase/server";

// The only link types this site accepts: an officer's invitation, and a password reset.
const TYPES = ["invite", "recovery"] as const;
const TOKEN_SHAPE = /^[A-Za-z0-9._-]{8,300}$/;

export async function acceptLink(form: FormData): Promise<void> {
  const tokenHash = String(form.get("token_hash") ?? "");
  const type = TYPES.find((t) => t === form.get("type"));
  let accepted = false;
  if (type && TOKEN_SHAPE.test(tokenHash)) {
    const supabase = await createSupabase();
    if (supabase) accepted = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }
  // redirect() works by throwing, so it stays outside any try block.
  redirect(accepted ? "/auth/set-password" : "/login?error=link");
}
