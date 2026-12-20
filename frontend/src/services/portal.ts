import { redirect } from "next/navigation";

import type { Me } from "@/api/types";
import { codeUrl } from "@/lib/second-step";

import { getMe } from "./session";

// Who is using the portal. Someone signed out signs in first; an officer who has not passed the
// second step does that first (the code page sends them to set it up if they never have).
export async function portalUser(next: string): Promise<Me> {
  const me = await getMe();
  if (!me) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (me.mfa_required && !me.mfa_verified) redirect(codeUrl(next));
  return me;
}
