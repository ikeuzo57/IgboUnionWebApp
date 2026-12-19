import type { Me } from "@/api/types";
import { createSupabase } from "@/lib/supabase/server";

import { get } from "./api";

// Who is signed in, according to FastAPI, which is the real authority. The Next.js server reads
// the session cookie and forwards the access token over the private network; the browser never
// holds or sends it. Returns null when nobody is signed in, the token is no longer accepted, or
// sign-in is not configured. Throws ApiError if FastAPI itself is unavailable.
export async function getMe(): Promise<Me | null> {
  const supabase = await createSupabase();
  if (!supabase) return null;
  // The token is only forwarded, never trusted here: FastAPI checks it again.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  return get<Me>("/me", undefined, token);
}
