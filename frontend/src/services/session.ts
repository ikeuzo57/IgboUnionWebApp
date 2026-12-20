import type { Me } from "@/api/types";
import { enrolUrl, codeUrl } from "@/lib/second-step";
import { createSupabase } from "@/lib/supabase/server";

import { get } from "./api";

// Who is signed in, according to FastAPI, which is the real authority. The Next.js server reads
// the session cookie and forwards the access token over the private network; the browser never
// holds or sends it. Returns null when nobody is signed in, the token is no longer accepted, or
// sign-in is not configured. Throws ApiError if FastAPI itself is unavailable.
export async function accessToken(): Promise<string | null> {
  const supabase = await createSupabase();
  if (!supabase) return null;
  // The token is only forwarded, never trusted here: FastAPI checks it again.
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function getMe(): Promise<Me | null> {
  const token = await accessToken();
  if (!token) return null;
  return get<Me>("/me", undefined, token);
}

// Where a person goes once their password is accepted. A fresh session has not passed the
// second step, so anyone with an authenticator is asked for its code; an officer without one is
// sent to set one up. If FastAPI cannot be asked, they continue: it still refuses officer
// permissions until the step is done.
export async function destinationAfterPassword(token: string | undefined, hasAuthenticator: boolean, next: string): Promise<string> {
  if (hasAuthenticator) return codeUrl(next);
  if (!token) return next;
  try {
    const me = await get<Me>("/me", undefined, token);
    return me?.mfa_required ? enrolUrl(next) : next;
  } catch {
    return next;
  }
}
