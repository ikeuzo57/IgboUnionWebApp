// Read at run time on the server, so one built image works for UAT and production. These are
// deliberately not NEXT_PUBLIC_ variables: nothing here ever reaches the browser. The key is
// Supabase's publishable key, which is not a secret, but the browser has no use for it
// because there is no Supabase client in browser code. The service-role (secret) key never
// belongs in this application.
export type SupabaseConfig = { url: string; key: string };

export function supabaseConfig(): SupabaseConfig | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

// Supabase names its session cookies sb-<project>-auth-token, in numbered chunks (.0, .1) when
// the value is long. Other sb- cookies (such as a code verifier) are not a session.
export const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

// The session lives in cookies the browser's JavaScript can never read. @supabase/ssr sets
// them readable by default because it expects a browser client; there is none here.
export const AUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
} as const;

export function hardenCookie<T extends object>(options: T): Omit<T, keyof typeof AUTH_COOKIE_OPTIONS> & typeof AUTH_COOKIE_OPTIONS {
  return { ...options, ...AUTH_COOKIE_OPTIONS };
}
