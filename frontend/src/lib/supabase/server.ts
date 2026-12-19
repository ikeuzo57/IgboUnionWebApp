import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { hardenCookie, supabaseConfig } from "./config";

// A new client for every request: it holds that visitor's session and must not be shared.
// Returns null when the project is not configured, so pages can say so instead of crashing.
export async function createSupabase() {
  // Always read the cookies first, even when sign-in is not configured. That marks every page
  // using this as per-request: otherwise Next.js could build /account once, at build time, and
  // serve that frozen answer to everyone.
  const store = await cookies();
  const config = supabaseConfig();
  if (!config) return null;
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, hardenCookie(options));
        } catch {
          // Server Components cannot write cookies. proxy.ts refreshes the session on every
          // request, so nothing is lost.
        }
      },
    },
  });
}
