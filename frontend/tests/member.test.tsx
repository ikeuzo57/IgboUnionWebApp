import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { MyAttendance, MyDashboard, MyDues, Me } from "@/api/types";

let me: Me;
vi.mock("@/services/session", () => ({ getMe: async () => me, accessToken: async () => "t" }));
const get = vi.fn();
vi.mock("@/services/api", () => ({
  get: (...args: unknown[]) => get(...args),
  ApiError: class extends Error {
    constructor(readonly status: number | null) {
      super("api");
    }
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));
vi.mock("@/app/(auth)/account/actions", () => ({ signOut: async () => {} }));
// What Supabase says about the signed-in person's authenticators.
let secondStep: { verified: { id: string; name: string }[]; unfinished: string[]; passed: boolean } | null = null;
vi.mock("@/lib/supabase/server", () => ({ createSupabase: async () => ({}) }));
vi.mock("@/lib/supabase/factors", () => ({ readSecondStep: async () => secondStep }));

import AttendancePage from "@/app/member/attendance/page";
import DuesPage from "@/app/member/dues/page";
import DashboardPage from "@/app/member/page";
import { initialsOf, isOnlyMember, dayOnly, percentOf } from "@/lib/member";
import { ApiError } from "@/services/api";

const member: Me = { id: "u", email: "ada@example.org", roles: ["MEMBER"], permissions: [], mfa_required: false, mfa_verified: false };
const officer: Me = { ...member, roles: ["MEMBER", "SECRETARY"], permissions: ["content.manage"], mfa_required: true, mfa_verified: true };

const payment = { id: "p1", received_on: "2026-01-16", method: "check", total_cents: 5000, lines: [{ charge: "registration" as const, amount_cents: 5000 }], status: "approved" as const, reversed: false };
const dashboard: MyDashboard = {
  member: { member_no: "IU-2026-0007", first_name: "Chinedu", last_name: "Okafor", status: "active", joined_at: "2023-03-15T15:00:00Z" },
  dues: { status: "current", balance_cents: 0, pending_cents: 0, credit_cents: 0, paid_up_year: 2026 },
  recent_payments: [payment, { ...payment, id: "p2", received_on: "2024-01-12", status: "pending" }],
  attendance: { year: 2026, per_year: 10, present: 8, excused: 1, absent: 1 },
};
const dues: MyDues = {
  ...dashboard.dues,
  registration: { owed_cents: 5000, paid_cents: 5000, pending_cents: 0, balance_cents: 0 },
  superfund: { owed_cents: 10000, paid_cents: 10000, pending_cents: 0, balance_cents: 0 },
  dues: { owed_cents: 10000, paid_cents: 10000, pending_cents: 0, balance_cents: 0 },
  years: [{ year: 2026, owed_cents: 10000, paid_cents: 10000, balance_cents: 0 }],
  payments: [payment],
};
const attendance: MyAttendance = {
  ...dashboard.attendance,
  meetings: [
    { meeting_id: "m1", title: "March general meeting", starts_at: "2026-03-14T18:00:00Z", status: "present" },
    { meeting_id: "m2", title: "February general meeting", starts_at: "2026-02-14T18:00:00Z", status: null },
  ],
};
const event = {
  id: "e1",
  title: "New Yam Festival 2026",
  description: "Join us.",
  location: "Forest Park",
  starts_at: "2098-09-20T17:00:00Z",
  ends_at: "2098-09-20T22:00:00Z",
  image_path: null,
  image: { alt_text: "Dancers", decorative: false, width: 1280, height: 960, focal_x: 0.5, focal_y: 0.5, sizes: [{ path: "media-public/a.webp", width: 640, height: 480 }] },
  categories: [],
};

function answer(overrides: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { "/me/dashboard": dashboard, "/me/dues": dues, "/me/attendance": attendance, "/events": { items: [event], total: 3, limit: 3, offset: 0 }, ...overrides };
  get.mockImplementation(async (path: string) => {
    const value = data[path];
    if (value instanceof Error) throw value;
    return value ?? null;
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});
beforeEach(() => {
  vi.clearAllMocks();
  secondStep = null;
  vi.stubEnv("MEDIA_BASE_URL", "https://media.example");
  me = member;
  answer();
});

test("the dashboard greets the member and shows the four cards", async () => {
  render(await DashboardPage());

  expect(screen.getByRole("heading", { name: "Welcome back, Chinedu!" })).toBeTruthy();
  expect(screen.getByText("Member since March 15, 2023")).toBeTruthy();
  const cards = within(screen.getByRole("list", { name: "Your membership at a glance" }));
  expect(cards.getByText("Current")).toBeTruthy();
  expect(cards.getByText("Paid up for 2026")).toBeTruthy();
  expect(cards.getByText("8 of 10")).toBeTruthy();
  expect(cards.getByText(/80% of the 10 held/)).toBeTruthy();
  expect(cards.getByText("3")).toBeTruthy();
  expect(cards.getByText("IU-2026-0007")).toBeTruthy();
  expect(cards.getByText("Active Member")).toBeTruthy();
});

test("the header and menu show the member, only their pages, and a way out", async () => {
  render(await DashboardPage());

  expect(screen.getByText("CO")).toBeTruthy();
  expect(screen.getByText("Chinedu Okafor")).toBeTruthy();
  const menu = within(screen.getByRole("navigation", { name: "Member portal" }));
  expect(menu.getAllByRole("link").map((link) => link.textContent)).toEqual(["Dashboard", "Dues & Payments", "Attendance", "Events", "Gallery", "Settings"]);
  expect(menu.getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBe("page");
  expect(menu.getByRole("button", { name: "Logout" })).toBeTruthy();
  // Pages that are not built yet are not offered, and there is no bell.
  for (const missing of ["My Profile", "Newsletters", "Documents", "Member Directory", "Support"]) expect(screen.queryByText(missing)).toBeNull();
  expect(screen.queryByRole("link", { name: "Admin Portal" })).toBeNull();
});

test("an officer who is also a member is offered the Admin Portal", async () => {
  me = officer;

  render(await DashboardPage());

  expect(screen.getAllByRole("link", { name: "Admin Portal" })[0].getAttribute("href")).toBe("/admin");
});

test("the next event stands in for an announcement, with its picture in every size", async () => {
  render(await DashboardPage());

  expect(screen.getByRole("heading", { name: "Next Event" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "New Yam Festival 2026" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Read More" }).getAttribute("href")).toBe("/events/e1");
  expect(screen.getByRole("img", { name: "Dancers" }).getAttribute("src")).toBe("https://media.example/media-public/a.webp");
  expect(get).toHaveBeenCalledWith("/events", expect.any(URLSearchParams));
});

test("no events says so, and the page still works", async () => {
  answer({ "/events": { items: [], total: 0, limit: 3, offset: 0 } });

  render(await DashboardPage());

  expect(screen.getByText(/No upcoming events are scheduled yet/)).toBeTruthy();
  expect(screen.getByText("Nothing is scheduled yet.")).toBeTruthy();
});

test("the payment history says paid or awaiting approval, and the ring spells out each count", async () => {
  render(await DashboardPage());

  const history = within(screen.getByRole("heading", { name: "My Dues Payment History" }).closest("section")!);
  expect(history.getByText("Paid")).toBeTruthy();
  expect(history.getByText("Awaiting approval")).toBeTruthy();
  expect(history.getAllByText("$50.00")).toHaveLength(2);
  expect(history.getByText("Jan 16, 2026")).toBeTruthy();
  const ring = within(screen.getByRole("heading", { name: "My Attendance Overview" }).closest("section")!);
  expect(ring.getByText("8 (80%)")).toBeTruthy();
  expect(ring.getByRole("img").getAttribute("aria-label")).toBe("Attendance: 8 present, 1 excused, 1 absent");
});

test("a balance due shows the amount, and payments waiting for approval are named", async () => {
  answer({ "/me/dashboard": { ...dashboard, dues: { status: "due", balance_cents: 12500, pending_cents: 2000, credit_cents: 0, paid_up_year: null } } });

  render(await DashboardPage());

  expect(screen.getByText("Balance due")).toBeTruthy();
  expect(screen.getByText(/\$125\.00 owed · \$20\.00 awaiting approval/)).toBeTruthy();
});

test("nothing charged yet and no meetings are shown plainly", async () => {
  answer({ "/me/dashboard": { ...dashboard, dues: { ...dashboard.dues, status: "none", paid_up_year: null }, recent_payments: [], attendance: { year: 2026, per_year: 10, present: 0, excused: 0, absent: 0 } } });

  render(await DashboardPage());

  expect(screen.getByText("Nothing charged yet")).toBeTruthy();
  expect(screen.getByText("No payments are recorded yet.")).toBeTruthy();
  expect(screen.getByText("0 of 10")).toBeTruthy();
});

test("quick links hold only what exists, with how to pay in place of online payment", async () => {
  render(await DashboardPage());

  const links = within(screen.getByRole("heading", { name: "Quick Links" }).closest("section")!);
  expect(links.getAllByRole("link").map((link) => link.textContent)).toEqual(["How to pay your dues", "View Attendance", "Visit Gallery"]);
  expect(links.getByText(/contact the Treasurer/i)).toBeTruthy();
  expect(screen.queryByText("Make Dues Payment")).toBeNull();
});

test.each([
  ["a sign-in with no member record", null],
  ["a member who has left or an officer who is no member", new ApiError(403)],
])("%s is told so", async (_name, outcome) => {
  answer({ "/me/dashboard": outcome });

  render(await DashboardPage());

  expect(screen.getByRole("heading", { name: /not linked to an active member record/ })).toBeTruthy();
});

test("someone signed out is sent to sign in", async () => {
  me = null as unknown as Me;

  await expect(DashboardPage()).rejects.toThrow("redirect:/login?next=%2Fmember");
});

test("my dues shows the balances, the years, each payment and how to pay", async () => {
  render(await DuesPage());

  expect(screen.getByRole("heading", { name: "Dues & Payments" })).toBeTruthy();
  expect(screen.getByText("Paid up for 2026")).toBeTruthy();
  const owed = within(screen.getByRole("heading", { name: "What you owe" }).closest("section")!);
  expect(owed.getByRole("row", { name: /Superfund \$100\.00 \$100\.00 \$0\.00/ })).toBeTruthy();
  expect(owed.getByRole("row", { name: /2026 \$100\.00 \$100\.00 \$0\.00/ })).toBeTruthy();
  const history = within(screen.getByRole("heading", { name: "My payments" }).closest("section")!);
  expect(history.getByRole("row", { name: /Jan 16, 2026 Registration Check \$50\.00 Paid/ })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "How to pay your dues" }).closest("section")!.id).toBe("how-to-pay");
});

test("my dues says what is owed, waiting for approval and paid ahead, and marks reversals", async () => {
  answer({
    "/me/dues": { ...dues, status: "due", balance_cents: 4000, pending_cents: 1000, credit_cents: 500, paid_up_year: null, payments: [{ ...payment, reversed: true }] },
  });

  render(await DuesPage());

  expect(screen.getByText("$40.00 owed in all")).toBeTruthy();
  expect(screen.getByText(/\$10\.00 is recorded and waiting for a second officer/)).toBeTruthy();
  expect(screen.getByText(/\$5\.00 paid ahead/)).toBeTruthy();
  expect(screen.getByText("Reversed")).toBeTruthy();
});

test("my attendance shows the count, the ring and each meeting, with years to choose from", async () => {
  render(await AttendancePage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "8 of 10 meetings attended in 2026" })).toBeTruthy();
  const meetings = within(screen.getByRole("heading", { name: "Meetings held so far" }).closest("section")!);
  expect(meetings.getByRole("row", { name: /March general meeting .* Present/ })).toBeTruthy();
  expect(meetings.getByRole("row", { name: /February general meeting .* Not marked/ })).toBeTruthy();
  const years = within(screen.getByRole("navigation", { name: "Year" }));
  expect(years.getAllByRole("link").map((link) => link.textContent)).toEqual(["2026", "2025", "2024"]);
  expect(years.getByRole("link", { name: "2026" }).getAttribute("aria-current")).toBe("page");
  expect(years.getByRole("link", { name: "2025" }).getAttribute("href")).toBe("/member/attendance?year=2025");
  expect(screen.getByText(/counted out of the Union's 10 meetings a year/)).toBeTruthy();
});

test("a year in the address is asked for, and a silly one is ignored", async () => {
  await AttendancePage({ searchParams: Promise.resolve({ year: "2025" }) });
  expect((get.mock.calls.find((call) => call[0] === "/me/attendance")![1] as URLSearchParams).get("year")).toBe("2025");

  get.mockClear();
  await AttendancePage({ searchParams: Promise.resolve({ year: "../../me" }) });
  expect(get.mock.calls.find((call) => call[0] === "/me/attendance")![1]).toBeUndefined();
});

test("a year with no meetings says so", async () => {
  answer({ "/me/attendance": { ...attendance, year: 2025, present: 0, excused: 0, absent: 0, meetings: [] } });

  render(await AttendancePage({ searchParams: Promise.resolve({ year: "2025" }) }));

  expect(screen.getByText("No meetings have been held in 2025 yet.")).toBeTruthy();
});

test.each([["the dashboard", () => DashboardPage(), "%2Fmember"], ["dues", () => DuesPage(), "%2Fmember%2Fdues"]])(
  "%s asks a member who switched on an authenticator for its code first",
  async (_name, page, next) => {
    secondStep = { verified: [{ id: "f1", name: "Phone" }], unfinished: [], passed: false };

    await expect(page()).rejects.toThrow(`redirect:/auth/verify-code?next=${next}`);
    expect(get).not.toHaveBeenCalledWith("/me/dashboard", undefined, "t");
  },
);

test("a member who passed the code, or has no authenticator, goes straight in", async () => {
  secondStep = { verified: [{ id: "f1", name: "Phone" }], unfinished: [], passed: true };
  me = { ...member, mfa_verified: true };
  render(await DashboardPage());
  expect(screen.getByRole("heading", { name: "Welcome back, Chinedu!" })).toBeTruthy();
});

test("the small rules", () => {
  expect(initialsOf("chinedu", "okafor")).toBe("CO");
  expect(initialsOf("", "")).toBe("?");
  expect(percentOf(8, 10)).toBe(80);
  expect(percentOf(0, 0)).toBe(0);
  expect(dayOnly("2026-01-16")).toBe("Jan 16, 2026");
  expect(isOnlyMember(member)).toBe(true);
  expect(isOnlyMember(officer)).toBe(false);
  expect(isOnlyMember({ ...member, roles: [] })).toBe(false);
});
