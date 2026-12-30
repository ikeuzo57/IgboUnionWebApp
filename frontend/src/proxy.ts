import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE, hardenCookie, supabaseConfig } from "@/lib/supabase/config";

// Pages that need someone signed in. This is a convenience only: it saves a trip to a page that
// would just redirect. The real checks are in the page and, above all, in FastAPI.
const PROTECTED = ["/account", "/auth/set-password", "/auth/enrol", "/auth/verify-code", "/admin", "/member"];
// Pages whose answers belong to one person, so no shared cache may keep them.
const PRIVATE = ["/login", "/account", "/auth", "/admin", "/member"];

const startsWith = (path: string, prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Only a real session cookie counts: anything else would make us ask Supabase to check it.
  const hasSession = request.cookies.getAll().some((cookie) => SESSION_COOKIE.test(cookie.name) && cookie.value);

  if (!hasSession && startsWith(pathname, PROTECTED)) {
    const target = new URL("/login", request.url);
    target.searchParams.set("next", pathname);
    return NextResponse.redirect(target);
  }

  let response = NextResponse.next({ request });
  const config = supabaseConfig();
  // Anonymous visitors cost nothing: only someone holding a session has it refreshed.
  if (config && hasSession) {
    const supabase = createServerClient(config.url, config.key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list, headers) {
          // The refreshed session must reach both this request's pages and the browser.
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, hardenCookie(options));
          for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
        },
      },
    });
    // Verifies the token and refreshes it when it is about to expire.
    await supabase.auth.getClaims();
  }
  // A Server Action can be posted to any page, and its answer may carry an authenticator key.
  if (startsWith(pathname, PRIVATE) || request.headers.has("next-action")) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  // Everything except static files and images. Each exclusion ends at a "/" or the end of the
  // path, so a future route such as /health-fund is not skipped by accident.
  matcher: ["/((?!_next/static|_next/image|images/|favicon\\.ico$|icon\\.png$|health$).*)"],
};
