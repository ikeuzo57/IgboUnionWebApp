// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const getClaims = vi.fn().mockResolvedValue({ data: null, error: null });
vi.mock("@supabase/ssr", () => ({ createServerClient: vi.fn(() => ({ auth: { getClaims } })) }));

import { config, proxy } from "@/proxy";

const request = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost:3000${path}`, cookie ? { headers: { cookie } } : undefined);

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://example-project.supabase.co");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "publishable-key-for-tests");
});
afterEach(() => {
  vi.unstubAllEnvs();
  getClaims.mockClear();
});

test("a signed-out visitor to the account page is sent to sign in, and returns afterwards", async () => {
  const response = await proxy(request("/account"));

  expect(response.status).toBe(307);
  expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
  expect(new URL(response.headers.get("location")!).searchParams.get("next")).toBe("/account");
});

test("so is a visitor to the set-password page", async () => {
  const response = await proxy(request("/auth/set-password"));

  expect(response.status).toBe(307);
});

test.each(["/auth/enrol", "/auth/verify-code"])("%s needs someone signed in", async (path) => {
  const response = await proxy(request(path));

  expect(response.status).toBe(307);
});

test("public pages are untouched and an anonymous visitor costs no Supabase call", async () => {
  const response = await proxy(request("/events"));

  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBeNull();
  expect(getClaims).not.toHaveBeenCalled();
});

test("someone holding a session has it checked and refreshed", async () => {
  const response = await proxy(request("/events", "sb-example-auth-token=abc"));

  expect(response.status).toBe(200);
  expect(getClaims).toHaveBeenCalledOnce();
});

test.each(["/login", "/account", "/auth/callback", "/auth/set-password", "/admin/applications"])(
  "%s is never kept by a shared cache",
  async (path) => {
    const response = await proxy(request(path, "sb-example-auth-token=abc"));

    expect(response.headers.get("cache-control")).toBe("private, no-store");
  },
);

test("the sign-in page is not mistaken for a longer path", async () => {
  const response = await proxy(request("/loginx", "sb-example-auth-token=abc"));

  expect(response.headers.get("cache-control")).toBeNull();
});

test("without a configured project a session cookie is simply ignored", async () => {
  vi.stubEnv("SUPABASE_URL", "");

  const response = await proxy(request("/events", "sb-example-auth-token=abc"));

  expect(response.status).toBe(200);
  expect(getClaims).not.toHaveBeenCalled();
});

test("only a real session cookie counts: a code verifier or an empty value does not", async () => {
  await proxy(request("/events", "sb-example-auth-token-code-verifier=abc"));
  await proxy(request("/events", "sb-example-auth-token="));
  await proxy(request("/events", "sb-=abc"));
  expect(getClaims).not.toHaveBeenCalled();

  await proxy(request("/events", "sb-example-auth-token.0=abc"));
  expect(getClaims).toHaveBeenCalledOnce();
});

test("static files and images are not run through the proxy", () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`);

  expect(matcher.test("/_next/static/chunk.js")).toBe(false);
  expect(matcher.test("/images/hero/skyline.webp")).toBe(false);
  expect(matcher.test("/health")).toBe(false);
  expect(matcher.test("/favicon.ico")).toBe(false);
  expect(matcher.test("/icon.png")).toBe(false);
  expect(matcher.test("/login")).toBe(true);
  expect(matcher.test("/account")).toBe(true);
});

test("a path that merely starts like an excluded one is still covered", () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`);

  expect(matcher.test("/health-fund")).toBe(true);
  expect(matcher.test("/imagesgallery")).toBe(true);
  expect(matcher.test("/icon.png.html")).toBe(true);
});

test("the answer to a server action posted to an ordinary page is never cached", async () => {
  const response = await proxy(new NextRequest("http://localhost:3000/events", { method: "POST", headers: { "next-action": "abc" } }));

  expect(response.headers.get("cache-control")).toBe("private, no-store");
});
