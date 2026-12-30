import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { ApprovalList, DuesPage, DuesPayment, MemberDues, Me } from "@/api/types";

const ID = "11111111-2222-3333-4444-555555555555";
const PAYMENT = "99999999-2222-3333-4444-555555555555";

let me: Me;
vi.mock("@/services/session", () => ({ getMe: async () => me, accessToken: async () => "t" }));
const get = vi.fn();
const post = vi.fn();
const postFor = vi.fn();
vi.mock("@/services/api", () => ({
  get: (...args: unknown[]) => get(...args),
  post: (...args: unknown[]) => post(...args),
  postFor: (...args: unknown[]) => postFor(...args),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

import ApprovalsPage from "@/app/admin/dues/approvals/page";
import { approvePayment, generateDues, rejectPayment, reversePayment, savePayment } from "@/app/admin/dues/actions";
import MemberPage from "@/app/admin/dues/[id]/page";
import ListPage from "@/app/admin/dues/page";
import { duesViewFrom, searchFrom } from "@/content/admin-dues";
import { visibleSections } from "@/lib/portal";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["TREASURER"], permissions, mfa_required: true, mfa_verified: true });

const balance = { owed_cents: 0, paid_cents: 0, pending_cents: 0, balance_cents: 0 };
const payment: DuesPayment = {
  id: PAYMENT,
  kind: "payment",
  status: "pending",
  received_on: "2026-12-20",
  method: "check",
  reference: "1001",
  reason: null,
  decision_reason: null,
  at_approval: false,
  total_cents: 3_000,
  lines: [{ charge: "superfund", amount_cents: 3_000 }],
  created_at: "2026-12-20T18:00:00Z",
  decided_at: null,
  reverses_id: null,
  reversed: false,
  reversal_pending: false,
  entered_by_me: false,
  can_decide: true,
  can_reverse: false,
};
const dues: MemberDues = {
  member: { id: ID, member_no: "IU-2026-0001", first_name: "Ada", last_name: "Obi", status: "active", marital_status: "single" },
  registration: { owed_cents: 5_000, paid_cents: 5_000, pending_cents: 0, balance_cents: 0 },
  superfund: { owed_cents: 10_000, paid_cents: 0, pending_cents: 3_000, balance_cents: 10_000 },
  dues: {
    ...balance,
    owed_cents: 20_000,
    paid_cents: 5_000,
    balance_cents: 15_000,
    carried_forward_cents: 10_000,
    credit_cents: 0,
    years: [
      { year: 2026, owed_cents: 10_000, paid_cents: 5_000, balance_cents: 5_000 },
      { year: 2027, owed_cents: 10_000, paid_cents: 0, balance_cents: 10_000 },
    ],
  },
  total_balance_cents: 25_000,
  payments: [payment],
  can_record: true,
};
const page: DuesPage = {
  items: [{ ...dues.member, registration_balance_cents: 0, superfund_balance_cents: 10_000, dues_balance_cents: 15_000, total_balance_cents: 25_000, credit_cents: 0, pending_cents: 3_000 }],
  total: 1,
  limit: 20,
  offset: 0,
};
const queue: ApprovalList = {
  items: [
    { id: PAYMENT, kind: "payment", member_id: ID, member_no: "IU-2026-0001", first_name: "Ada", last_name: "Obi", received_on: "2026-12-20", method: "check", total_cents: 3_000, reason: null, created_at: "2026-12-20T18:00:00Z", entered_by_me: false, can_decide: true },
    { id: "2", kind: "reversal", member_id: ID, member_no: "IU-2026-0001", first_name: "Ada", last_name: "Obi", received_on: "2026-12-21", method: null, total_cents: 500, reason: "Entered twice <b>oops</b>", created_at: "2026-12-21T18:00:00Z", entered_by_me: true, can_decide: false },
  ],
};

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const showMember = async (query: Record<string, string> = {}) => render(await MemberPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(query) }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["dues.manage"]);
  get.mockImplementation(async (path: string) => (path === "/admin/dues/members" ? page : path === "/admin/dues/approvals" ? queue : dues));
});

test("dues are offered to those who manage or read them, and to nobody else", () => {
  expect(visibleSections(["dues.manage"]).map((s) => s.href)).toEqual(["/admin/dashboard", "/admin/dues"]);
  expect(visibleSections(["view.all"]).map((s) => s.href)).toContain("/admin/dues");
  for (const permissions of [["members.read"], ["content.manage"], ["messages.manage"], ["audit.read"]]) {
    expect(visibleSections(permissions).map((s) => s.href)).not.toContain("/admin/dues");
  }
});

test("the view and the search text fall back safely", () => {
  expect(duesViewFrom("owing")).toBe("owing");
  expect(duesViewFrom("x")).toBe("all");
  expect(searchFrom("  ada ")).toBe("ada");
  expect(searchFrom("x".repeat(300))).toHaveLength(100);
});

test("the list shows what each member owes in dollars and cents, and what waits", async () => {
  render(await ListPage({ searchParams: Promise.resolve({ q: "ada", view: "owing" }) }));

  const params = get.mock.calls.find((call) => call[0] === "/admin/dues/members")![1] as URLSearchParams;
  expect(Object.fromEntries(params)).toMatchObject({ q: "ada", owing: "true", limit: "20", offset: "0" });
  expect(screen.getAllByText("$100.00").length).toBeGreaterThan(0);
  expect(screen.getByText("$250.00")).toBeTruthy();
  expect(screen.getByText("$30.00 waiting")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open the dues of Ada Obi" }).getAttribute("href")).toBe(`/admin/dues/${ID}`);
  expect(screen.getByRole("link", { name: "Payments waiting for a second officer" })).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
});

test("the Treasurer can add a year of dues, a reader cannot", async () => {
  render(await ListPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("button", { name: "Add Dues for the Year" })).toBeTruthy();
  cleanup();

  me = officer(["view.all"]);
  render(await ListPage({ searchParams: Promise.resolve({}) }));
  expect(screen.queryByRole("button", { name: "Add Dues for the Year" })).toBeNull();
});

test("dues paid ahead are shown apart from what is owed", async () => {
  get.mockImplementation(async () => ({ ...page, items: [{ ...page.items[0], total_balance_cents: 10_000, dues_balance_cents: 0, credit_cents: 700 }] }));

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByText("$7.00 dues paid ahead")).toBeTruthy();
});

test("someone without permission is told so and nothing is asked for", async () => {
  me = officer(["members.read", "audit.read"]);

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("a member's page shows where they stand, year by year, with what is carried forward", async () => {
  await showMember();

  const table = screen.getByRole("heading", { name: "Where they stand" }).closest("section")!;
  expect(within(table).getByText("Total owed: $250.00")).toBeTruthy();
  expect(within(table).getByText("$30.00 waiting")).toBeTruthy();
  expect(within(table).getByText(/\$100\.00 is carried forward from earlier years/)).toBeTruthy();
  const years = screen.getByRole("heading", { name: "Dues by year" }).closest("section")!;
  expect(within(years).getByText("2026")).toBeTruthy();
  expect(within(years).getByText("2027")).toBeTruthy();
});

test("a credit is shown apart and does not reduce the total owed", async () => {
  get.mockResolvedValue({ ...dues, total_balance_cents: 10_000, dues: { ...dues.dues, credit_cents: 1_000 } });

  await showMember();

  expect(screen.getByText("Total owed: $100.00")).toBeTruthy();
  expect(screen.getByText(/\$10\.00 of dues paid ahead is credit/)).toBeTruthy();
});

test("a rejected payment shows why, and reversing the payment from approval carries a warning", async () => {
  get.mockResolvedValue({ ...dues, payments: [{ ...payment, status: "rejected", can_decide: false, decision_reason: "Wrong <b>member</b>" }] });
  await showMember();
  expect(screen.getByText("Rejected because: Wrong <b>member</b>")).toBeTruthy();
  cleanup();

  get.mockResolvedValue({ ...dues, payments: [{ ...payment, status: "approved", can_decide: false, can_reverse: true, at_approval: true }] });
  await showMember();
  expect(screen.getByText(/leaves the registration fee owing again/)).toBeTruthy();
});

test("an odd notice name in the address shows no notice", async () => {
  await showMember({ notice: "constructor" });
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a pending payment from someone else can be approved or rejected with a reason", async () => {
  await showMember();

  expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
  expect(screen.getByLabelText("Reason for rejecting")).toBeTruthy();
  expect(screen.getByText("Waiting for a second officer")).toBeTruthy();
});

test("a payment the officer entered cannot be approved by them", async () => {
  get.mockResolvedValue({ ...dues, payments: [{ ...payment, can_decide: false, entered_by_me: true }] });

  await showMember();

  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.getByText(/You entered this, so a different officer has to approve it/)).toBeTruthy();
});

test("an approved payment can be reversed with a reason, and a reversed one says so", async () => {
  get.mockResolvedValue({ ...dues, payments: [{ ...payment, status: "approved", can_decide: false, can_reverse: true }] });
  await showMember();
  expect(screen.getByRole("button", { name: "Reverse this payment" })).toBeTruthy();
  cleanup();

  get.mockResolvedValue({ ...dues, payments: [{ ...payment, status: "approved", can_decide: false, reversed: true }] });
  await showMember();
  expect(screen.getByText("Reversed")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Reverse this payment" })).toBeNull();
});

test("the record form is there for the Treasurer, with Registration only while it is owed, and not for a reader", async () => {
  await showMember();
  expect(screen.getByRole("button", { name: "Record Payment" })).toBeTruthy();
  expect(screen.queryByLabelText("Registration ($)")).toBeNull();
  expect(screen.getByLabelText("Superfund ($)")).toBeTruthy();
  cleanup();

  get.mockResolvedValue({ ...dues, registration: { owed_cents: 5_000, paid_cents: 0, pending_cents: 0, balance_cents: 5_000 } });
  await showMember();
  expect(screen.getByLabelText("Registration ($)")).toBeTruthy();
  cleanup();

  me = officer(["view.all"]);
  get.mockResolvedValue({ ...dues, can_record: false, payments: [{ ...payment, can_decide: false }] });
  await showMember();
  expect(screen.queryByRole("button", { name: "Record Payment" })).toBeNull();
});

test("a member with no dues is told how to get some", async () => {
  get.mockResolvedValue({ ...dues, member: { ...dues.member, marital_status: null }, dues: { ...dues.dues, years: [], owed_cents: 0, paid_cents: 0, balance_cents: 0, carried_forward_cents: 0 } });

  await showMember();

  expect(screen.getByText(/Set their marital status on the member record first/)).toBeTruthy();
});

test("reasons and references are shown as plain text", async () => {
  get.mockResolvedValue({ ...dues, payments: [{ ...payment, reason: "Wrong <b>member</b>", reference: "<i>1</i>" }] });

  const { container } = await (async () => ({ container: (await showMember(), document.body) }))();

  expect(screen.getByText("Reason: Wrong <b>member</b>")).toBeTruthy();
  expect(container.querySelector("li b, li i")).toBeNull();
});

test("an unknown or malformed member is not found", async () => {
  get.mockResolvedValue(null);
  await expect(showMember()).rejects.toThrow("not-found");
  await expect(MemberPage({ params: Promise.resolve({ id: "../me" }), searchParams: Promise.resolve({}) })).rejects.toThrow("not-found");
});

test("the approvals queue lists what waits, and only offers what the officer may do", async () => {
  render(await ApprovalsPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByText("$30.00", { exact: false })).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1);
  expect(screen.getByText("Reason: Entered twice <b>oops</b>")).toBeTruthy();
  expect(screen.getByText(/You entered this, so a different officer has to approve it/)).toBeTruthy();
});

test("an empty queue says so", async () => {
  get.mockResolvedValue({ items: [] });

  render(await ApprovalsPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByText("Nothing is waiting.")).toBeTruthy();
});

// --- the actions ---------------------------------------------------------------------------------

const entry = (extra: Partial<Record<string, string>> = {}) =>
  form({ id: ID, received_on: "2026-12-20", method: "check", reference: " 1001 ", registration: "", superfund: "40", dues: "12.50", ...(extra as Record<string, string>) });

test("recording sends dollars as cents and goes to the member's page", async () => {
  post.mockResolvedValue(201);

  await expect(savePayment({}, entry())).rejects.toThrow(`redirect:/admin/dues/${ID}?notice=recorded`);

  expect(post).toHaveBeenCalledWith(`/admin/dues/members/${ID}/payments`, "t", {
    received_on: "2026-12-20",
    method: "check",
    reference: "1001",
    registration_cents: 0,
    superfund_cents: 4000,
    dues_cents: 1250,
    allow_duplicate: false,
  });
});

test("a possible duplicate keeps what was typed and offers to record it anyway", async () => {
  post.mockResolvedValue(409);

  const state = await savePayment({}, entry());

  expect(state.duplicate).toBe(true);
  expect(state.error).toMatch(/may already exist/);
  expect(state.values?.superfund).toBe("40");

  post.mockResolvedValue(201);
  await expect(savePayment({}, entry({ allow_duplicate: "on" }))).rejects.toThrow("?notice=recorded");
  expect(post.mock.calls[1][2]).toMatchObject({ allow_duplicate: true });
});

test.each([
  [422, /cannot be paid beyond/],
  [503, /could not be saved/],
])("a recording answered %i says so and keeps what was typed", async (status, message) => {
  post.mockResolvedValue(status);

  const state = await savePayment({}, entry());

  expect(state.error).toMatch(message);
  expect(state.values?.dues).toBe("12.50");
});

test.each([
  { superfund: "-5" },
  { dues: "12.505" },
  { registration: "abc" },
  { superfund: "", dues: "", registration: "" },
  { method: "gold" },
  { method: "" },
  { received_on: "yesterday" },
  { reference: "x".repeat(61) },
])("an odd payment %j sends nothing", async (change) => {
  const state = await savePayment({}, entry(change));

  expect(state.error).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
});

test("recording without a session goes to sign in", async () => {
  post.mockResolvedValue(401);

  await expect(savePayment({}, entry())).rejects.toThrow("redirect:/login");
});

test("a bad member id never reaches the API", async () => {
  await expect(savePayment({}, entry({ id: "../me" }))).rejects.toThrow("redirect:/admin/dues");
  await expect(approvePayment(form({ id: "../me" }))).rejects.toThrow("redirect:/admin/dues/approvals");
  expect(post).not.toHaveBeenCalled();
});

test("approving goes back to where the officer was, and says if it is their own entry", async () => {
  post.mockResolvedValue(200);
  await expect(approvePayment(form({ id: PAYMENT }))).rejects.toThrow("redirect:/admin/dues/approvals?notice=approved");
  await expect(approvePayment(form({ id: PAYMENT, back: ID }))).rejects.toThrow(`redirect:/admin/dues/${ID}?notice=approved`);
  expect(post).toHaveBeenCalledWith(`/admin/dues/payments/${PAYMENT}/approve`, "t", undefined);

  post.mockResolvedValue(403);
  await expect(approvePayment(form({ id: PAYMENT }))).rejects.toThrow("?notice=own");
  post.mockResolvedValue(409);
  await expect(approvePayment(form({ id: PAYMENT }))).rejects.toThrow("?notice=changed");
});

test("an odd back address is ignored", async () => {
  post.mockResolvedValue(200);

  await expect(approvePayment(form({ id: PAYMENT, back: "https://evil.example" }))).rejects.toThrow("redirect:/admin/dues/approvals?notice=approved");
});

test("rejecting and reversing need a reason and send it", async () => {
  await expect(rejectPayment(form({ id: PAYMENT, reason: "  " }))).rejects.toThrow("?notice=reason");
  await expect(reversePayment(form({ id: PAYMENT, reason: "x".repeat(501) }))).rejects.toThrow("?notice=refused");
  expect(post).not.toHaveBeenCalled();

  post.mockResolvedValue(200);
  await expect(rejectPayment(form({ id: PAYMENT, reason: " Wrong member " }))).rejects.toThrow("?notice=rejected");
  expect(post).toHaveBeenCalledWith(`/admin/dues/payments/${PAYMENT}/reject`, "t", { reason: "Wrong member" });

  post.mockResolvedValue(201);
  await expect(reversePayment(form({ id: PAYMENT, reason: "Entered twice", back: ID }))).rejects.toThrow(`redirect:/admin/dues/${ID}?notice=reversalAsked`);
  expect(post).toHaveBeenLastCalledWith(`/admin/dues/payments/${PAYMENT}/reverse`, "t", { reason: "Entered twice" });
});

test("generating a year needs the confirmation that it cannot be taken back", async () => {
  const state = await generateDues({}, form({ year: "2027" }));

  expect(state.error).toMatch(/cannot be taken back/);
  expect(postFor).not.toHaveBeenCalled();
});

test("generating a year shows how many were added and who was skipped", async () => {
  postFor.mockResolvedValue({ status: 200, data: { year: 2027, created: 3, skipped_no_marital_status: [{ member_id: ID, first_name: "Ada", last_name: "Obi" }] } });

  const state = await generateDues({}, form({ year: "2027", confirm: "on" }));

  expect(postFor).toHaveBeenCalledWith("/admin/dues/generate", "t", { year: 2027 });
  expect(state.result).toEqual({ year: 2027, created: 3, skipped: [{ id: ID, name: "Ada Obi" }] });
});

test.each([["abc"], ["1999"], ["2101"], ["2027.5"], [""]])("the year %j sends nothing", async (year) => {
  const state = await generateDues({}, form({ year, confirm: "on" }));

  expect(state.error).toBeTruthy();
  expect(postFor).not.toHaveBeenCalled();
});

test.each([
  [422, /too far ahead/],
  [503, /could not be done/],
])("generating answered %i says so", async (status, message) => {
  postFor.mockResolvedValue({ status, data: null });

  const state = await generateDues({}, form({ year: "2027", confirm: "on" }));

  expect(state.error).toMatch(message);
});
