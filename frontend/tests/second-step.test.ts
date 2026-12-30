import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

import { codeUrl, enrolUrl, nextStep } from "@/lib/second-step";
import { destinationAfterPassword } from "@/services/session";

beforeEach(() => vi.stubEnv("API_INTERNAL_URL", "http://api.test:8000"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const me = (mfa_required: boolean, roles: string[] = [], permissions: string[] = []) =>
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify({ mfa_required, roles, permissions }), { status: 200 })));

test.each([
  [{ hasAuthenticator: true, passed: false, required: true }, codeUrl("/events")],
  [{ hasAuthenticator: true, passed: false, required: false }, codeUrl("/events")],
  [{ hasAuthenticator: true, passed: true, required: true }, "/events"],
  [{ hasAuthenticator: false, passed: false, required: true }, enrolUrl("/events")],
  [{ hasAuthenticator: false, passed: false, required: false }, "/events"],
])("where the second step takes someone: %j", (state, expected) => {
  expect(nextStep({ ...state, next: "/events" })).toBe(expected);
});

test("the page asked for is carried through, encoded", () => {
  expect(codeUrl("/events?category=a&page=2")).toBe("/auth/verify-code?next=%2Fevents%3Fcategory%3Da%26page%3D2");
});

test("after a password, someone with an authenticator is asked for its code", async () => {
  me(true, ["SECRETARY"], ["content.manage"]);

  // An officer with nothing else asked for lands on the dashboard, after the code.
  expect(await destinationAfterPassword("token", true, "/account")).toBe(codeUrl("/admin/dashboard"));
});

test("a member who holds no office lands on the member portal when nothing else was asked for", async () => {
  me(false, ["MEMBER"]);

  expect(await destinationAfterPassword("token", false, "/account")).toBe("/member");
  // With an authenticator they still pass the code page first, then arrive at the portal.
  expect(await destinationAfterPassword("token", true, "/account")).toBe(codeUrl("/member"));
});

test("a page that was asked for is kept, and officers keep the account page", async () => {
  me(false, ["MEMBER"]);
  expect(await destinationAfterPassword("token", false, "/events")).toBe("/events");

  // An officer is sent to set up the second step first, and then to the dashboard.
  me(true, ["MEMBER", "SECRETARY"], ["content.manage"]);
  expect(await destinationAfterPassword("token", false, "/account")).toBe(enrolUrl("/admin/dashboard"));
  expect(await destinationAfterPassword("token", false, "/admin/events")).toBe(enrolUrl("/admin/events"));
  // Someone with no role at all keeps the account page.
  me(false, []);
  expect(await destinationAfterPassword("token", false, "/account")).toBe("/account");
});

test("an officer without one is sent to set it up", async () => {
  me(true);

  expect(await destinationAfterPassword("token", false, "/account")).toBe(enrolUrl("/account"));
});

test("a member without one goes where they asked", async () => {
  me(false);

  expect(await destinationAfterPassword("token", false, "/account")).toBe("/account");
});

test("if the API cannot say, the person continues: it still refuses officer permissions", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));

  expect(await destinationAfterPassword("token", false, "/account")).toBe("/account");
});
