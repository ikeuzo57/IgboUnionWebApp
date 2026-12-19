import type { SupabaseClient } from "@supabase/supabase-js";

export type Authenticator = { id: string; name: string };
export type SecondStep = { verified: Authenticator[]; unfinished: string[]; passed: boolean };

// The signed-in person's authenticator apps, asked of Supabase itself rather than read from the
// cookie. Returns null when nobody is signed in; throws if Supabase cannot say.
export async function readSecondStep(supabase: SupabaseClient): Promise<SecondStep | null> {
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) return null;
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw new Error("Could not list authenticators");
  const totp = data.all.filter((factor) => factor.factor_type === "totp");
  return {
    verified: totp.filter((f) => f.status === "verified").map((f) => ({ id: f.id, name: f.friendly_name ?? "Authenticator" })),
    unfinished: totp.filter((f) => f.status !== "verified").map((f) => f.id),
    passed: claimsData.claims.aal === "aal2",
  };
}

async function remove(supabase: SupabaseClient, ids: string[]): Promise<void> {
  for (const factorId of ids) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    // No id or secret in the message. The next code entry tries again.
    if (error) console.warn("An unfinished authenticator setup could not be removed");
  }
}

// Clear out abandoned setups before starting a new one.
export async function removeUnfinished(supabase: SupabaseClient, ids: string[]): Promise<void> {
  await remove(supabase, ids);
}

// Anyone who knew the password before the second step existed could have started a setup of their
// own and could still finish it. So once a code has been accepted, every unfinished setup is
// deleted, going by a list read afterwards: one added while the code was being checked is caught
// too, and Supabase allows no new ones from a password alone once an authenticator is confirmed.
export async function removeAllUnfinished(supabase: SupabaseClient): Promise<void> {
  try {
    const step = await readSecondStep(supabase);
    if (step) await remove(supabase, step.unfinished);
  } catch {
    console.warn("Unfinished authenticator setups could not be checked");
  }
}
