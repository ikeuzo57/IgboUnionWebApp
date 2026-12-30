import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { MemberDetail, MemberPage, Me } from "@/api/types";

const ID = "11111111-2222-3333-4444-555555555555";

let me: Me;
vi.mock("@/services/session", () => ({ getMe: async () => me, accessToken: async () => "t" }));
const get = vi.fn();
const post = vi.fn();
vi.mock("@/services/api", () => ({ get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args), postFor: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

import DetailPage from "@/app/admin/members/[id]/page";
import { setMemberMaritalStatus, setMemberStatus } from "@/app/admin/members/actions";
import ListPage from "@/app/admin/members/page";
import { memberViewFrom, searchFrom } from "@/content/admin-members";
import { visibleSections } from "@/lib/portal";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["TREASURER"], permissions, mfa_required: true, mfa_verified: true });

const member: MemberDetail = {
  id: ID,
  member_no: "IU-2026-0001",
  first_name: "Ada",
  last_name: "Obi",
  email: "ada@example.org",
  marital_status: "married",
  status: "active",
  joined_at: "2026-12-01T12:00:00Z",
  phone: "314-555-0100",
  birth_month: 2,
  birth_day: 29,
  has_account: false,
  can_change: true,
  is_own: false,
  history: [{ kind: "status", note: "Moved to <b>Texas</b>", created_at: "2026-12-05T12:00:00Z" }],
};
const page: MemberPage = { items: [member, { ...member, id: "2", first_name: "Eze", marital_status: null }], total: 2, limit: 20, offset: 0 };

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const showDetail = async (query: Record<string, string> = {}) => render(await DetailPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(query) }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["members.read", "members.approve"]);
  get.mockImplementation(async (path: string) => (path === "/admin/members" ? page : member));
});

test("members are offered to those who can read them, after Membership Applications", () => {
  expect(visibleSections(["members.read"]).map((s) => s.href)).toEqual(["/admin/dashboard", "/admin/applications", "/admin/members"]);
  expect(visibleSections(["view.all"]).map((s) => s.href)).toContain("/admin/members");
  expect(visibleSections(["content.manage"]).map((s) => s.href)).not.toContain("/admin/members");
});

test.each([[undefined, "active"], ["inactive", "inactive"], ["all", "all"], ["x", "active"]])("view %s is %s", (value, view) => {
  expect(memberViewFrom(value)).toBe(view);
});

test("the search text is trimmed and cut to what the API takes", () => {
  expect(searchFrom("  ada ")).toBe("ada");
  expect(searchFrom("x".repeat(300))).toHaveLength(100);
  expect(searchFrom(undefined)).toBe("");
});

test("the list shows number, name, marital status, and flags a missing one", async () => {
  render(await ListPage({ searchParams: Promise.resolve({ q: "ada", view: "all" }) }));

  const params = get.mock.calls.find((call) => call[0] === "/admin/members")![1] as URLSearchParams;
  expect(Object.fromEntries(params)).toMatchObject({ view: "all", q: "ada", limit: "20", offset: "0" });
  expect(screen.getAllByText("IU-2026-0001")).toHaveLength(2);
  expect(screen.getByText("Married")).toBeTruthy();
  expect(screen.getByText("Not given")).toBeTruthy();
  expect((screen.getByLabelText("Search by name, email or member number") as HTMLInputElement).value).toBe("ada");
  expect(screen.getByRole("link", { name: "Open Ada Obi" }).getAttribute("href")).toBe(`/admin/members/${ID}`);
  expect(post).not.toHaveBeenCalled();
});

test("an empty list says so", async () => {
  get.mockImplementation(async () => ({ ...page, items: [], total: 0 }));

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByText("No members to show.")).toBeTruthy();
});

test("someone without permission is told so and nothing is asked for", async () => {
  me = officer(["content.manage", "audit.read"]);

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("the detail shows the record with the birthday as month and day, and both change forms", async () => {
  await showDetail();

  expect(screen.getByText("IU-2026-0001")).toBeTruthy();
  expect(screen.getByText("February 29")).toBeTruthy();
  expect(screen.getByText("Not yet activated")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Mark inactive" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save marital status" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Correct marital status" })).toBeTruthy();
});

test("a member with no marital status is asked to set it", async () => {
  get.mockResolvedValue({ ...member, marital_status: null, status: "inactive" });

  await showDetail();

  expect(screen.getByRole("heading", { name: "Set marital status" })).toBeTruthy();
  expect(screen.getByText(/Not given: set it/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Mark active" })).toBeTruthy();
});

test("a reader sees the record but no forms, and an own record says so", async () => {
  get.mockResolvedValue({ ...member, can_change: false });
  await showDetail();
  expect(screen.queryAllByRole("button").map((button) => button.textContent?.trim())).toEqual(["Logout"]);
  cleanup();

  get.mockResolvedValue({ ...member, can_change: false, is_own: true });
  await showDetail();
  expect(screen.getByText(/your own record/)).toBeTruthy();
});

test("the detail of an unknown or malformed id is not found", async () => {
  get.mockResolvedValue(null);
  await expect(showDetail()).rejects.toThrow("not-found");
  await expect(DetailPage({ params: Promise.resolve({ id: "../me" }), searchParams: Promise.resolve({}) })).rejects.toThrow("not-found");
});

test("marking inactive sends the status on screen and the reason", async () => {
  post.mockResolvedValue(200);

  await expect(setMemberStatus(form({ id: ID, seen_status: "active", status: "inactive", note: " Moved away " }))).rejects.toThrow(`redirect:/admin/members/${ID}?notice=status`);

  expect(post).toHaveBeenCalledWith(`/admin/members/${ID}/status`, "t", { seen_status: "active", status: "inactive", note: "Moved away" });
});

test("setting marital status sends what was seen, including nothing", async () => {
  post.mockResolvedValue(200);

  await expect(setMemberMaritalStatus(form({ id: ID, seen_marital_status: "", marital_status: "single", note: "Said so at the meeting" }))).rejects.toThrow("?notice=marital");
  expect(post).toHaveBeenCalledWith(`/admin/members/${ID}/marital-status`, "t", { seen_marital_status: null, marital_status: "single", note: "Said so at the meeting" });

  await expect(setMemberMaritalStatus(form({ id: ID, seen_marital_status: "single", marital_status: "married", note: "Married in June" }))).rejects.toThrow("?notice=marital");
  expect(post.mock.calls[1][2]).toMatchObject({ seen_marital_status: "single", marital_status: "married" });
});

test.each([
  [409, "changed"],
  [403, "own"],
  [422, "refused"],
  [503, "failed"],
])("a change answered %i says %s", async (code, notice) => {
  post.mockResolvedValue(code);

  await expect(setMemberStatus(form({ id: ID, seen_status: "active", status: "inactive", note: "x" }))).rejects.toThrow(`notice=${notice}`);
});

test("a change without a session goes to sign in", async () => {
  post.mockResolvedValue(401);

  await expect(setMemberStatus(form({ id: ID, seen_status: "active", status: "inactive", note: "x" }))).rejects.toThrow("redirect:/login");
});

test("a missing or oversized reason sends nothing", async () => {
  await expect(setMemberStatus(form({ id: ID, seen_status: "active", status: "inactive", note: "  " }))).rejects.toThrow("notice=note");
  await expect(setMemberStatus(form({ id: ID, seen_status: "active", status: "inactive", note: "x".repeat(501) }))).rejects.toThrow("notice=refused");
  await expect(setMemberMaritalStatus(form({ id: ID, seen_marital_status: "", marital_status: "single", note: "" }))).rejects.toThrow("notice=note");
  expect(post).not.toHaveBeenCalled();
});

test.each([
  { id: "../me", seen_status: "active", status: "inactive", note: "x" },
  { id: ID, seen_status: "bogus", status: "inactive", note: "x" },
  { id: ID, seen_status: "active", status: "deleted", note: "x" },
])("a bad status change %j sends nothing", async (values) => {
  await expect(setMemberStatus(form(values))).rejects.toThrow("redirect:/admin/members");
  expect(post).not.toHaveBeenCalled();
});

test.each([
  { id: ID, seen_marital_status: "", marital_status: "divorced", note: "x" },
  { id: ID, seen_marital_status: "widowed", marital_status: "single", note: "x" },
  { id: "x", seen_marital_status: "", marital_status: "single", note: "x" },
])("a bad marital change %j sends nothing", async (values) => {
  await expect(setMemberMaritalStatus(form(values))).rejects.toThrow("redirect:/admin/members");
  expect(post).not.toHaveBeenCalled();
});

test("the reasons for earlier changes are shown as plain text", async () => {
  const { container } = await (async () => showDetail())().then(() => ({ container: document.body }));

  expect(screen.getByRole("heading", { name: "Changes and reasons" })).toBeTruthy();
  expect(screen.getByText("Status changed")).toBeTruthy();
  expect(screen.getByText("Moved to <b>Texas</b>")).toBeTruthy();
  expect(container.querySelector("li b")).toBeNull();
});

test("a member with no changes has no history section", async () => {
  get.mockResolvedValue({ ...member, history: [] });

  await showDetail();

  expect(screen.queryByRole("heading", { name: "Changes and reasons" })).toBeNull();
});

test("a page past what the API can serve shows the last one it can", async () => {
  render(await ListPage({ searchParams: Promise.resolve({ page: "5000" }) }));

  const params = get.mock.calls.find((call) => call[0] === "/admin/members")![1] as URLSearchParams;
  expect(Number(params.get("offset"))).toBeLessThanOrEqual(10_000);
});
