import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { ApplicationDetail, ApplicationPage, Me } from "@/api/types";

const ID = "11111111-2222-3333-4444-555555555555";

let me: Me | null;
let token: string | null = "t";
vi.mock("@/services/session", () => ({ getMe: async () => me, accessToken: async () => token }));

const get = vi.fn();
const post = vi.fn();
vi.mock("@/services/api", () => ({ get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

import { approveApplication, rejectApplication } from "@/app/admin/applications/[id]/actions";
import DetailPage from "@/app/admin/applications/[id]/page";
import ListPage from "@/app/admin/applications/page";
import { pageFrom, viewFrom, visibleSections } from "@/lib/portal";

const officer = (permissions: string[], passed = true): Me => ({
  id: "me",
  email: "officer@example.org",
  roles: ["TREASURER"],
  permissions,
  mfa_required: true,
  mfa_verified: passed,
});

const summary = { id: ID, first_name: "Ada", last_name: "Example", email: "ada@example.org", status: "submitted" as const, created_at: "2026-12-01T12:00:00Z" };
const list: ApplicationPage = { items: [summary], total: 1, limit: 20, offset: 0 };
const detail: ApplicationDetail = {
  ...summary,
  phone: "314-555-0100",
  marital_status: "married",
  birth_month: 2,
  birth_day: 29,
  adult_confirmed_at: "2026-12-01T12:00:00Z",
  heard_about: "event",
  heard_about_note: null,
  decided_at: null,
  decision_note: null,
  duplicates: [],
  can_approve: true,
  can_reject: true,
  is_own: false,
};

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const showList = async (query: Record<string, string> = {}) => render(await ListPage({ searchParams: Promise.resolve(query) }));
const showDetail = async (query: Record<string, string> = {}) =>
  render(await DetailPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(query) }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["members.read", "members.approve"]);
  token = "t";
});

test("sections follow the person's permissions", () => {
  // Every officer is offered the dashboard first; someone who holds no permission is offered nothing.
  expect(visibleSections(["view.all"]).map((s) => s.href)).toEqual(["/admin/dashboard", "/admin/applications", "/admin/members", "/admin/dues", "/admin/attendance", "/admin/events", "/admin/gallery", "/admin/images", "/admin/sponsors"]);
  expect(visibleSections(["messages.manage"]).map((s) => s.href)).toEqual(["/admin/dashboard", "/admin/messages"]);
  expect(visibleSections(["members.read"]).map((s) => s.href)).toEqual(["/admin/dashboard", "/admin/applications", "/admin/members"]);
  expect(visibleSections(["roles.manage", "settings.manage"]).map((s) => s.href)).toEqual(["/admin/dashboard", "/admin/roles"]);
  expect(visibleSections(["settings.manage"]).map((s) => s.href)).toEqual(["/admin/dashboard"]);
  expect(visibleSections(["audit.read"]).map((s) => s.href)).toEqual(["/admin/dashboard", "/admin/audit"]);
  expect(visibleSections([])).toHaveLength(0);
});

test("anything unexpected in the address falls back to the first page of pending", () => {
  expect([viewFrom("nonsense"), viewFrom(undefined), viewFrom("approved")]).toEqual(["pending", "pending", "approved"]);
  expect([pageFrom("-1"), pageFrom("2.5"), pageFrom("abc"), pageFrom("1e9"), pageFrom("3")]).toEqual([1, 1, 1, 1, 3]);
});

test.each([
  ["someone signed out", null, "redirect:/login?next=%2Fadmin%2Fapplications"],
  ["an officer who has not entered a code", officer(["members.read"], false), "redirect:/auth/verify-code?next=%2Fadmin%2Fapplications"],
])("%s is sent away before anything is read", async (_who, who, to) => {
  me = who;

  await expect(showList()).rejects.toThrow(to);
  expect(get).not.toHaveBeenCalled();
});

test("someone without permission is told so, and no applications are asked for", async () => {
  me = officer(["roles.manage"]);

  await showList();

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("the list asks for the chosen page and links each application for review", async () => {
  get.mockResolvedValue({ ...list, total: 45 });

  await showList({ view: "all", page: "2" });

  expect(get.mock.calls[0][1].toString()).toBe("view=all&limit=20&offset=20");
  expect(screen.getByRole("link", { name: "Review Ada Example" }).getAttribute("href")).toBe(`/admin/applications/${ID}`);
  expect(screen.getByText("Page 2 of 3")).toBeTruthy();
});

test("the detail page offers only what the API says this officer may do", async () => {
  get.mockResolvedValue({ ...detail, can_approve: false, can_reject: false });

  await showDetail();

  expect(screen.queryByRole("button", { name: "Approve Application" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject Application" })).toBeNull();
  expect(screen.getByText(/Not verified/)).toBeTruthy();
});

test("the detail page shows marital status and the birthday as month and day, never an age or year", async () => {
  get.mockResolvedValue(detail);

  await showDetail();

  expect(screen.getByText("Marital status").nextSibling?.textContent).toBe("Married");
  expect(screen.getByText("Birthday").nextSibling?.textContent).toBe("February 29");
  expect(screen.getByText("Confirmed 18 or older").nextSibling?.textContent).toMatch(/^Yes, on /);
  expect(screen.queryByText("Age")).toBeNull();
});

test("an application from before the new questions says so", async () => {
  get.mockResolvedValue({ ...detail, marital_status: null, adult_confirmed_at: null });

  await showDetail();

  expect(screen.getByText("Marital status").nextSibling?.textContent).toBe("Not given");
  expect(screen.getByText("Confirmed 18 or older").nextSibling?.textContent).toMatch(/^Not asked/);
});

test("the detail page shows duplicates, and applicant text as plain text", async () => {
  get.mockResolvedValue({ ...detail, heard_about: "other", heard_about_note: "<img src=x>", duplicates: [{ ...summary, id: "9", matches: ["phone", "name"] }] });

  const { container } = await showDetail();

  expect(screen.getByText(/same phone number and name/)).toBeTruthy();
  expect(screen.getByText(/<img src=x>/)).toBeTruthy();
  expect(container.querySelector('img[src="x"]')).toBeNull();
  expect(screen.getByRole("button", { name: "Approve Application" })).toBeTruthy();
});

test("an id that is not an id never reaches the API", async () => {
  await expect(DetailPage({ params: Promise.resolve({ id: "../me" }), searchParams: Promise.resolve({}) })).rejects.toThrow("not-found");
  await expect(approveApplication(form({ id: "../me" }))).rejects.toThrow("redirect:/admin/applications");
  expect(get).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

// What the approval step takes: the $50 received, when and how, and any Superfund or dues paid now.
const approval = (extra: Partial<Record<string, string>> = {}) =>
  form({ id: ID, registration_received: "on", received_on: "2026-12-20", method: "cash", reference: " 1001 ", superfund: "40", dues: "12.50", ...(extra as Record<string, string>) });

test("approving sends the $50 confirmation, the date, the method and any extra amounts in cents", async () => {
  post.mockResolvedValue(200);

  await expect(approveApplication(approval())).rejects.toThrow(`redirect:/admin/applications/${ID}?notice=approved`);

  expect(post).toHaveBeenCalledWith(`/admin/applications/${ID}/approve`, "t", {
    registration_received: true,
    received_on: "2026-12-20",
    method: "cash",
    reference: "1001",
    superfund_cents: 4000,
    dues_cents: 1250,
  });
});

test("the Superfund and dues boxes may be left empty", async () => {
  post.mockResolvedValue(200);

  await expect(approveApplication(approval({ superfund: "", dues: "" }))).rejects.toThrow("?notice=approved");

  expect(post.mock.calls[0][2]).toMatchObject({ superfund_cents: 0, dues_cents: 0, reference: "1001" });
});

test.each([
  [409, `?notice=changed`],
  [403, `?notice=failed`],
  [422, `?notice=paymentRefused`],
])("approving that answers %i says so", async (status, notice) => {
  post.mockResolvedValue(status);

  await expect(approveApplication(approval())).rejects.toThrow(`redirect:/admin/applications/${ID}${notice}`);
});

test.each([
  { registration_received: "" },
  { method: "gold" },
  { method: "" },
  { received_on: "yesterday" },
  { superfund: "-5" },
  { superfund: "1e3" },
  { dues: "12.505" },
  { dues: "abc" },
  { reference: "x".repeat(61) },
])("an incomplete or odd approval %j sends nothing", async (change) => {
  const data = approval(change);
  if (change.registration_received === "") data.delete("registration_received");

  await expect(approveApplication(data)).rejects.toThrow("?notice=paymentInvalid");
  expect(post).not.toHaveBeenCalled();
});

test("approving without a session goes to sign in, and an unreachable API is reported", async () => {
  token = null;
  await expect(approveApplication(approval())).rejects.toThrow(`redirect:/login?next=`);
  expect(post).not.toHaveBeenCalled();

  token = "t";
  post.mockRejectedValue(new Error("down"));
  await expect(approveApplication(approval())).rejects.toThrow("?notice=failed");
});

test("the approval form asks for the $50, the date, the method and optional Superfund and dues", async () => {
  get.mockResolvedValue(detail);

  await showDetail();

  expect(screen.getByLabelText(/\$50\.00 registration fee has been received/)).toBeTruthy();
  expect(screen.getByLabelText("Date received")).toBeTruthy();
  expect(screen.getByLabelText("How it was paid")).toBeTruthy();
  expect(screen.getByLabelText(/Superfund paid now/)).toBeTruthy();
  expect(screen.getByLabelText(/Dues paid now/)).toBeTruthy();
});

test("rejecting needs a reason", async () => {
  for (const reason of ["", "   ", "x".repeat(501)]) {
    const state = await rejectApplication({}, form({ id: ID, reason, seen_status: "submitted" }));
    expect(state.error).toBeTruthy();
  }
  expect(post).not.toHaveBeenCalled();
});

test("rejecting sends the reason and the status the officer saw, and keeps the text if refused", async () => {
  post.mockResolvedValue(422);
  const state = await rejectApplication({}, form({ id: ID, reason: " Duplicate ", seen_status: "approved" }));
  expect(state).toMatchObject({ reason: "Duplicate" });
  expect(post).toHaveBeenCalledWith(`/admin/applications/${ID}/reject`, "t", { reason: "Duplicate", seen_status: "approved" });

  post.mockResolvedValue(200);
  await expect(rejectApplication({}, form({ id: ID, reason: "Duplicate", seen_status: "submitted" }))).rejects.toThrow("?notice=rejected");
});
