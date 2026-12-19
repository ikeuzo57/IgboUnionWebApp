// Supabase answers faster for an address it does not know than for a wrong password, because it
// has no password to check. Padding every refusal to the same minimum hides that difference.
export const REFUSAL_MIN_MS = 300;

export async function padTo(startedAt: number, minimumMs: number = REFUSAL_MIN_MS): Promise<void> {
  const wait = minimumMs - (Date.now() - startedAt);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}
