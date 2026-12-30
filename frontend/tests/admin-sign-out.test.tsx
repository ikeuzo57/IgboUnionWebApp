// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const signOut = vi.fn(async () => {});
vi.mock("@/app/(auth)/account/actions", () => ({ signOut: () => signOut() }));
const jar = vi.hoisted(() => ({ names: [] as string[] }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => jar.names.map((name) => ({ name, value: "x" })) }),
}));

import { PortalShell } from "@/components/admin/PortalShell";
import { SiteHeader } from "@/components/SiteHeader";
import { portalUser } from "@/services/portal";

const ME = {
  email: "treasurer@example.org",
  roles: ["MEMBER", "TREASURER"],
  permissions: ["dues.view"],
  mfa_required: true,
  mfa_verified: true,
};
const get = vi.hoisted(() => vi.fn());
vi.mock("@/services/session", () => ({ getMe: () => get() }));
vi.mock("@/services/admin-messages", () => ({ newMessageCount: async () => 0 }));

beforeEach(() => {
  jar.names = [];
  get.mockResolvedValue(ME);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test("every admin page offers Logout and says who is signed in", async () => {
  const me = await portalUser("/admin/dues");
  render(
    <PortalShell permissions={me.permissions} current="/admin/dues" title="Dues">
      <p>body</p>
    </PortalShell>,
  );
  const button = screen.getByRole("button", { name: "Logout" });
  expect(button.closest("form")).toBeTruthy();
  expect(screen.getByText("treasurer@example.org")).toBeTruthy();
  expect(screen.getByText(/Treasurer/)).toBeTruthy();
});

test("the side menu never shows another person's name", async () => {
  render(
    <PortalShell permissions={["dues.view"]} current="/admin/dues" title="Dues">
      <p>body</p>
    </PortalShell>,
  );
  expect(screen.queryByText(/Signed in as/)).toBeNull();
  expect(screen.getByRole("button", { name: "Logout" })).toBeTruthy();
});

test("the header offers Login to someone who is signed out", async () => {
  render(await SiteHeader({}));
  const link = screen.getByRole("link", { name: "Login" });
  expect(link.getAttribute("href")).toBe("/login");
  expect(screen.queryByRole("link", { name: "My Account" })).toBeNull();
});

test("the header hides Login from someone who is signed in", async () => {
  jar.names = ["sb-abcdef-auth-token.0", "sb-abcdef-auth-token.1"];
  render(await SiteHeader({}));
  expect(screen.queryByRole("link", { name: "Login" })).toBeNull();
  expect(screen.getByRole("link", { name: "My Account" }).getAttribute("href")).toBe("/account");
  expect(screen.queryByRole("link", { name: "Join Us" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Membership" })).toBeNull();
  expect(screen.getByRole("link", { name: "Gallery" })).toBeTruthy();
});

test("the header offers Join Us and Membership to a visitor", async () => {
  render(await SiteHeader({}));
  expect(screen.getByRole("link", { name: "Join Us" }).getAttribute("href")).toBe("/join");
  expect(screen.getByRole("link", { name: "Membership" })).toBeTruthy();
});

test("a login helper cookie alone is not a session", async () => {
  jar.names = ["sb-abcdef-auth-token-code-verifier", "theme"];
  render(await SiteHeader({}));
  expect(screen.getByRole("link", { name: "Login" })).toBeTruthy();
});
