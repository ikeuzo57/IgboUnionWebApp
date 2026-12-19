// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";

const signOutCall = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createSupabase: async () => ({ auth: { signOut: signOutCall } }) }));

const deleted: string[] = [];
const store = {
  getAll: () => [
    { name: "sb-example-auth-token", value: "a" },
    { name: "sb-example-auth-token.0", value: "b" },
    { name: "sb-example-auth-token.1", value: "c" },
    { name: "sb-example-auth-token-code-verifier", value: "d" },
    { name: "theme", value: "dark" },
  ],
  delete: (name: string) => deleted.push(name),
};
vi.mock("next/headers", () => ({ cookies: async () => store }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

import { signOut } from "@/app/(auth)/account/actions";

afterEach(() => {
  signOutCall.mockReset();
  deleted.length = 0;
});

test("a normal sign-out ends the session once and clears the session cookies", async () => {
  signOutCall.mockResolvedValue({ error: null });

  await expect(signOut()).rejects.toThrow("redirect:/");

  expect(signOutCall).toHaveBeenCalledOnce();
  expect(deleted).toEqual(["sb-example-auth-token", "sb-example-auth-token.0", "sb-example-auth-token.1"]);
});

test("if Supabase cannot be reached the browser's session is still ended", async () => {
  signOutCall.mockResolvedValueOnce({ error: { status: 503 } }).mockResolvedValueOnce({ error: null });

  await expect(signOut()).rejects.toThrow("redirect:/");

  expect(signOutCall).toHaveBeenCalledTimes(2);
  expect(signOutCall).toHaveBeenLastCalledWith({ scope: "local" });
  expect(deleted).toContain("sb-example-auth-token");
});

test("other cookies are left alone", async () => {
  signOutCall.mockResolvedValue({ error: null });

  await expect(signOut()).rejects.toThrow("redirect:/");

  expect(deleted).not.toContain("theme");
  expect(deleted).not.toContain("sb-example-auth-token-code-verifier");
});
