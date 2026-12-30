import { redirect } from "next/navigation";

import type { EventPage, EventSummary, Me, MyAttendance, MyDashboard, MyDues } from "@/api/types";
import { nextStep } from "@/lib/second-step";
import { readSecondStep } from "@/lib/supabase/factors";
import { createSupabase } from "@/lib/supabase/server";

import { ApiError, get } from "./api";
import { portalUser } from "./portal";
import { accessToken } from "./session";

// Who is using a member page. Signed out goes to sign in. A member who has switched on an
// authenticator must pass its code first, just as on the account page: the member pages never
// open on a password alone for someone who asked for the second step. (FastAPI cannot see from a
// password-only token that an authenticator exists, so this is the page's guard.)
export async function memberUser(next: string): Promise<Me> {
  const me = await portalUser(next);
  const supabase = await createSupabase();
  const step = supabase ? await readSecondStep(supabase).catch(() => null) : null;
  if (step) {
    const destination = nextStep({ hasAuthenticator: step.verified.length > 0, passed: me.mfa_verified, required: me.mfa_required, next });
    if (destination !== next) redirect(destination);
  }
  return me;
}

// The member's own pages. Each call is made as the signed-in person and FastAPI answers about that
// person alone: no id is ever sent. null means the account is not linked to an active member.
async function mine<T>(path: string, params?: URLSearchParams): Promise<T | null> {
  const token = await accessToken();
  if (!token) return null;
  try {
    return await get<T>(path, params, token);
  } catch (error) {
    // 403: not a member, or one who has left. 404 comes back from get() as null.
    if (error instanceof ApiError && error.status === 403) return null;
    throw error;
  }
}

export const getMyDashboard = () => mine<MyDashboard>("/me/dashboard");
export const getMyDues = () => mine<MyDues>("/me/dues");
export const getMyAttendance = (year?: number) => mine<MyAttendance>("/me/attendance", year ? new URLSearchParams({ year: String(year) }) : undefined);

// The next few public events, and how many there are in all, for the dashboard.
export async function nextEvents(limit: number): Promise<{ items: EventSummary[]; total: number }> {
  const page = await get<EventPage>("/events", new URLSearchParams({ when: "upcoming", limit: String(limit) }));
  return page ? { items: page.items, total: page.total } : { items: [], total: 0 };
}
