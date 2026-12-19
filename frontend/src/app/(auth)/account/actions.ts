"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { SESSION_COOKIE } from "@/lib/supabase/config";
import { createSupabase } from "@/lib/supabase/server";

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
