import { redirect } from "next/navigation";

import type { Me } from "@/api/types";
import { codeUrl } from "@/lib/second-step";

import { newMessageCount } from "./admin-messages";
import { getMe } from "./session";

// The number of new Contact messages, kept against the permissions list of the person it was
// fetched for. Pages hand that same list to the side menu, so the count follows the request and
// can never reach anyone else.
const newMessages = new WeakMap<string[], number>();
export const newMessagesFor = (permissions: string[]): number => newMessages.get(permissions) ?? 0;

// Who is signed in, kept the same way, so the side menu can show it beside Logout.
const signedIn = new WeakMap<string[], { email: string | null; roles: string[] }>();
export const signedInFor = (permissions: string[]) => signedIn.get(permissions) ?? null;

// Who is using the portal. Someone signed out signs in first; an officer who has not passed the
// second step does that first (the code page sends them to set it up if they never have).
export async function portalUser(next: string): Promise<Me> {
  const me = await getMe();
  if (!me) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (me.mfa_required && !me.mfa_verified) redirect(codeUrl(next));
  signedIn.set(me.permissions, { email: me.email, roles: me.roles });
  if (me.permissions.includes("messages.manage")) newMessages.set(me.permissions, (await newMessageCount()) ?? 0);
  return me;
}
