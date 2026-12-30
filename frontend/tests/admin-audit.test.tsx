import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AuditPage, Me } from "@/api/types";

let me: Me;
vi.mock("@/services/session", () => ({ getMe: async () => me, accessToken: async () => "t" }));
const get = vi.fn();
vi.mock("@/services/api", () => ({ get: (...args: unknown[]) => get(...args), post: vi.fn(), postFor: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

import AuditLogPage from "@/app/admin/audit/page";
import { actionLabel, describeDetail, filtersFrom } from "@/content/admin-audit";
import { visibleSections } from "@/lib/portal";

const ACTOR = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["SUPER_ADMIN"], permissions, mfa_required: true, mfa_verified: true });

const page: AuditPage = {
  items: [
    {
      id: "1",
      occurred_at: "2098-01-10T18:00:00Z",
      actor_id: ACTOR,
      actor_kind: "user",
      action: "message.status",
      target_type: "contact_message",
      target_id: "11111111-2222-3333-4444-555555555555",
      detail: { from: "read", to: "archived" },
      request_id: null,
    },
    {
      id: "2",
      occurred_at: "2098-01-10T17:00:00Z",
      actor_id: null,
      actor_kind: "cli",
      action: "something.new",
      target_type: "user",
      target_id: "u-1",
      detail: { note: "<img src=x onerror=alert(1)>" },
      request_id: null,
    },
  ],
  total: 2,
  limit: 50,
  offset: 0,
};

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["audit.read"]);
  get.mockImplementation(async (path: string) => (path === "/admin/audit/actions" ? { actions: ["message.status", "role.grant"] } : page));
});

test("only those with audit.read are offered the log", () => {
  expect(visibleSections(["audit.read"]).map((s) => s.href)).toEqual(["/admin/dashboard", "/admin/audit"]);
  for (const permissions of [["view.all"], ["content.manage"], ["messages.manage"], ["roles.confirm"]]) {
    expect(visibleSections(permissions).map((s) => s.href)).not.toContain("/admin/audit");
  }
});

test("entries show who, what and about, in plain words", async () => {
  render(await AuditLogPage({ searchParams: Promise.resolve({}) }));

  // The same wording is also an option in the filter, so look inside the table.
  const row = within(screen.getByRole("table")).getByText("Archived or restored a Contact message").closest("tr")!;
  expect(within(row).getByText("Officer")).toBeTruthy();
  expect(within(row).getByRole("link", { name: "aaaaaaaa" }).getAttribute("href")).toBe(`/admin/audit?actor=${ACTOR}`);
  expect(within(row).getByText("from: read")).toBeTruthy();
  expect(within(row).getByText("to: archived")).toBeTruthy();
  expect(screen.getByText("Command line")).toBeTruthy();
  // An action the page has no wording for is shown as stored.
  expect(screen.getAllByText("something.new").length).toBeGreaterThan(0);
});

test("stored text is never turned into HTML", async () => {
  const { container } = render(await AuditLogPage({ searchParams: Promise.resolve({}) }));

  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByText("note: <img src=x onerror=alert(1)>")).toBeTruthy();
});

test("the filters are sent to the API and kept in the form and paging", async () => {
  get.mockImplementation(async (path: string) => (path === "/admin/audit/actions" ? { actions: ["message.status"] } : { ...page, total: 120 }));

  render(
    await AuditLogPage({
      searchParams: Promise.resolve({ action: "message.status", actor: ACTOR, record: "u-1", from: "2098-01-01", to: "2098-01-31", page: "2" }),
    }),
  );

  const params = get.mock.calls.find((call) => call[0] === "/admin/audit")![1] as URLSearchParams;
  expect(Object.fromEntries(params)).toEqual({
    limit: "50",
    offset: "50",
    action: "message.status",
    actor_id: ACTOR,
    target_id: "u-1",
    date_from: "2098-01-01",
    date_to: "2098-01-31",
  });
  expect((screen.getByLabelText("Done by (account id)") as HTMLInputElement).value).toBe(ACTOR);
  expect(screen.getByText("Page 2 of 3")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Next" }).getAttribute("href")).toContain("page=3");
  expect(screen.getByRole("link", { name: "Next" }).getAttribute("href")).toContain("action=message.status");
  expect(screen.getByRole("link", { name: "Clear filters" })).toBeTruthy();
});

test("invalid filters are left out and said so, instead of looking like a sign-out", async () => {
  render(await AuditLogPage({ searchParams: Promise.resolve({ action: "Bad Action", actor: "nope", from: "2098-02-31", to: "x" }) }));

  const params = get.mock.calls.find((call) => call[0] === "/admin/audit")![1] as URLSearchParams;
  expect([...params.keys()].sort()).toEqual(["limit", "offset"]);
  expect(screen.getByRole("status").textContent).toMatch(/not valid/);
});

test("days the API would refuse are left out", () => {
  expect(filtersFrom({ from: "0001-01-01", to: "9999-12-31" })).toEqual({ filters: {}, ignored: true });
});

test("a page past what the API can serve shows the last one it can", async () => {
  render(await AuditLogPage({ searchParams: Promise.resolve({ page: "5000" }) }));

  const params = get.mock.calls.find((call) => call[0] === "/admin/audit")![1] as URLSearchParams;
  expect(Number(params.get("offset"))).toBeLessThanOrEqual(100_000);
});

test("an end day before the start day is dropped", () => {
  expect(filtersFrom({ from: "2098-02-02", to: "2098-02-01" })).toEqual({ filters: { from: "2098-02-02" }, ignored: true });
});

test("an empty log says so", async () => {
  get.mockImplementation(async (path: string) => (path === "/admin/audit/actions" ? { actions: [] } : { ...page, items: [], total: 0 }));

  render(await AuditLogPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByText("No entries to show.")).toBeTruthy();
});

test("someone without audit.read is told so and nothing is asked for", async () => {
  me = officer(["view.all", "roles.confirm"]);

  render(await AuditLogPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("a refused session goes to sign in", async () => {
  get.mockResolvedValue(null);

  await expect(AuditLogPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect:/login");
});

test("details are short text: ids are shortened and long lists counted", () => {
  const ids = ["11111111-2222-3333-4444-555555555555", "b", "c", "d", "e"];

  expect(describeDetail({ ids, fields: ["name"], link: { from: null, to: "https://a.example" }, empty: [] })).toEqual([
    "ids: 5 (first 3: 11111111, b, c)",
    "fields: 1: name",
    "link: from none, to https://a.example",
    "empty: none",
  ]);
  expect(describeDetail(null)).toEqual([]);
  expect(describeDetail({ long: "x".repeat(300) })[0].length).toBeLessThan(140);
  expect(actionLabel("role.grant")).toBe("Granted a role");
});
