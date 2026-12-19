// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";

const store = { getAll: vi.fn(() => []), set: vi.fn() };
const cookies = vi.fn(async () => store);
vi.mock("next/headers", () => ({ cookies: () => cookies() }));

import { hardenCookie } from "@/lib/supabase/config";
import { createSupabase } from "@/lib/supabase/server";

afterEach(() => {
  vi.unstubAllEnvs();
  cookies.mockClear();
});

test("cookies are read even when sign-in is not configured, so pages are built per request", async () => {
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");

  expect(await createSupabase()).toBeNull();
  expect(cookies).toHaveBeenCalledOnce();
});

test("a configured project gives a client", async () => {
  vi.stubEnv("SUPABASE_URL", "https://example-project.supabase.co");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "publishable-key-for-tests");

  expect(await createSupabase()).not.toBeNull();
});

test("session cookies are always hidden from browser scripts and never sent across sites", () => {
  const options = hardenCookie({ maxAge: 400, httpOnly: false, sameSite: "none" as const, path: "/elsewhere" });

  expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  expect(options.maxAge).toBe(400);
});

test("removing a cookie keeps its expiry while still hardening it", () => {
  expect(hardenCookie({ maxAge: 0 })).toMatchObject({ maxAge: 0, httpOnly: true });
});
