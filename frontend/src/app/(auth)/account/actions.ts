"use server";

import { redirect } from "next/navigation";

import { createSupabase } from "@/lib/supabase/server";

export async function signOut(): Promise<void> {
  const supabase = await createSupabase();
  // Ends this browser's session and clears its cookies.
  if (supabase) await supabase.auth.signOut();
  redirect("/");
}
