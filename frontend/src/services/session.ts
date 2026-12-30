import type { Me } from "@/api/types";
import { MEMBER_HOME, OFFICER_HOME, isOfficer, isOnlyMember } from "@/lib/member";
import { enrolUrl, codeUrl } from "@/lib/second-step";
import { DEFAULT_AFTER_SIGN_IN } from "@/lib/safe-next";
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
  let me: Me | null = null;
  if (token) {
    try {
      me = await get<Me>("/me", undefined, token);
    } catch {
      me = null;
    }
  }
  // With nothing else asked for, an officer lands on the dashboard and a member with no office on
  // the member portal.
  const home = !me ? next : isOfficer(me) ? OFFICER_HOME : isOnlyMember(me) ? MEMBER_HOME : next;
  const target = next === DEFAULT_AFTER_SIGN_IN ? home : next;
  if (hasAuthenticator) return codeUrl(target);
  return me?.mfa_required ? enrolUrl(target) : target;
}
