import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { Dashboard, GallerySummary, Me } from "@/api/types";

let me: Me | null;
vi.mock("@/services/session", () => ({ getMe: async () => me, accessToken: async () => "t" }));
const get = vi.fn();
vi.mock("@/services/api", () => ({
  get: (...args: unknown[]) => get(...args),
  ApiError: class extends Error {},
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

import DashboardPage from "@/app/admin/dashboard/page";
import { PRESETS, linePoints, rangeFrom, rangeQuery, rangeText } from "@/lib/dashboard";

const officer = (permissions: string[], roles = ["TREASURER"]): Me => ({ id: "u", email: "treasurer@example.org", roles, permissions, mfa_required: true, mfa_verified: true });

const data: Dashboard = {
  range: { start: "2026-01-01", end: "2026-07-15" },
  members: { active: 324, joined_this_month: 18 },
  dues: { collected_cents: 1_245_000, charged_cents: 1_600_000, pending_cents: 355_000, percent_collected: 78, awaiting_approval_cents: 0, hidden_small_group: false },
  attendance: { rate_percent: 85, meetings: 6, marked: 200, present: 170 },
  events_held: 15,
  sponsors_showing: 18,
  growth: [
    { month: "2026-01", members: 300 },
    { month: "2026-02", members: 310 },
    { month: "2026-03", members: 324 },
  ],
  best_meetings: [
    { title: "March general meeting", starts_at: "2026-03-14T18:00:00Z", present: 80 },
    { title: "April general meeting", starts_at: "2026-04-11T18:00:00Z", present: 40 },
  ],
  activities: [
    { kind: "dues_payment", occurred_at: "2026-07-15T15:00:00Z", name: "John N.", amount_cents: 5_000, title: null },
    { kind: "new_member", occurred_at: "2026-07-14T15:00:00Z", name: "Ada M.", amount_cents: null, title: null },
    { kind: "attendance", occurred_at: "2026-07-13T15:00:00Z", name: null, amount_cents: null, title: "July meeting" },
    { kind: "event", occurred_at: "2026-07-12T15:00:00Z", name: null, amount_cents: null, title: "Yam Festival" },
    { kind: "album", occurred_at: "2026-07-11T15:00:00Z", name: null, amount_cents: null, title: "Festival photos" },
    { kind: "sponsor", occurred_at: "2026-07-10T15:00:00Z", name: null, amount_cents: null, title: "Ada Foods" },
  ],
};
const cover = (id: string, title: string, sizes = [{ path: "media-public/a.webp", width: 640, height: 480 }]): GallerySummary => ({
  id,
  title,
  category: "events",
  published_at: "2026-07-01T00:00:00Z",
  photo_count: 3,
  cover: { id: `${id}-p`, storage_key: null, thumb_key: null, alt_text: null, decorative: false, caption: null, width: 1600, height: 1067, focal_x: 0.3, focal_y: 0.6, sizes },
});
const event = { id: "e1", title: "Town Hall Meeting", description: "d", location: "Hall", starts_at: "2098-10-25T19:00:00Z", ends_at: "2098-10-25T21:00:00Z", image_path: null, image: null, categories: [] };

function answer(overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    "/admin/dashboard": data,
    "/galleries": { items: [cover("a1", "Yam Festival"), cover("a2", "Symposium")], total: 2, limit: 4, offset: 0 },
    "/events": { items: [event], total: 1, limit: 3, offset: 0 },
    ...overrides,
  };
  get.mockImplementation(async (path: string) => {
    const value = values[path];
    if (value instanceof Error) throw value;
    return value ?? null;
  });
}
const show = async (query: Record<string, string> = {}) => render(await DashboardPage({ searchParams: Promise.resolve(query) }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MEDIA_BASE_URL", "https://media.example");
  me = officer(["dues.manage"]);
  answer();
});

test("the five figures, with what each counts", async () => {
  await show();

  const cards = within(screen.getByRole("list", { name: "Key figures" }));
  expect(cards.getByText("324")).toBeTruthy();
  expect(cards.getByText("18 joined this month")).toBeTruthy();
  expect(cards.getByText("Active today")).toBeTruthy();
  expect(cards.getByText("$12,450.00")).toBeTruthy();
  expect(cards.getByText("78% of what was charged")).toBeTruthy();
  expect(cards.getByText("85%")).toBeTruthy();
  expect(cards.getByText("6 meetings held")).toBeTruthy();
  expect(cards.getByText("15")).toBeTruthy();
  expect(cards.getByText("18")).toBeTruthy();
  expect(cards.getByText("Showing today")).toBeTruthy();
});

test("every officer reads it, with their own role shown", async () => {
  for (const [permissions, roles, label] of [
    [["dues.manage"], ["TREASURER"], "Treasurer"],
    [["content.manage"], ["CONTENT_MANAGER"], "Content Manager"],
    [["roles.manage", "audit.read"], ["SUPER_ADMIN"], "Super Administrator"],
  ] as const) {
    cleanup();
    me = officer([...permissions], [...roles, "MEMBER"]);
    await show();
    expect(screen.getByRole("heading", { name: "Executive Dashboard" })).toBeTruthy();
    expect(screen.getByText(new RegExp(`treasurer@example\\.org · ${label}$`))).toBeTruthy();
  }
});

test("someone with no permission, or signed out, does not get the figures", async () => {
  me = officer([]);
  render(await DashboardPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalledWith("/admin/dashboard", expect.anything(), "t");

  cleanup();
  me = null;
  await expect(show()).rejects.toThrow("redirect:/login?next=%2Fadmin%2Fdashboard");
});

test("the menu offers the dashboard first, and it is the current page", async () => {
  await show();

  const menu = within(screen.getByRole("navigation", { name: "Admin Portal" }));
  expect(menu.getAllByRole("link")[0].textContent).toBe("Dashboard");
  expect(menu.getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBe("page");
});

test("it asks for this year to date, and a preset or custom range is passed on", async () => {
  await show();
  const year = new Date().getFullYear();
  const first = (get.mock.calls.find((call) => call[0] === "/admin/dashboard")![1] as URLSearchParams);
  expect(first.get("from")).toBe(`${year}-01-01`);

  get.mockClear();
  await show({ range: "last-year" });
  const last = get.mock.calls.find((call) => call[0] === "/admin/dashboard")![1] as URLSearchParams;
  expect([last.get("from"), last.get("to")]).toEqual([`${year - 1}-01-01`, `${year - 1}-12-31`]);

  get.mockClear();
  await show({ from: "2026-02-01", to: "2026-03-31" });
  const custom = get.mock.calls.find((call) => call[0] === "/admin/dashboard")![1] as URLSearchParams;
  expect([custom.get("from"), custom.get("to")]).toEqual(["2026-02-01", "2026-03-31"]);
});

test("the range bar names the range, marks the preset in use and keeps the custom dates", async () => {
  await show({ from: "2026-02-01", to: "2026-03-31" });

  const bar = within(screen.getByRole("region", { name: "Date range" }));
  expect(bar.getByText("Feb 1, 2026 - Mar 31, 2026")).toBeTruthy();
  expect(bar.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/admin/dashboard", "/admin/dashboard?range=30d", "/admin/dashboard?range=last-year"]);
  expect(bar.queryByRole("link", { current: "page" })).toBeNull();
  expect((bar.getByLabelText("From") as HTMLInputElement).value).toBe("2026-02-01");
});

test("the growth chart draws a point for each month, says what it counts, and has a table for screen readers", async () => {
  await show();

  const chart = within(screen.getByRole("heading", { name: "Membership Growth" }).closest("section")!);
  expect(chart.getByRole("img").getAttribute("aria-label")).toBe("Members by month, from 300 to 324");
  expect(chart.getByRole("img").querySelectorAll("circle")).toHaveLength(3);
  expect(chart.getAllByRole("row")).toHaveLength(4);
  expect(chart.getByText(/Members who have left are not taken away/)).toBeTruthy();
});

test("the ring shows collected, pending and the total charged, and the money waiting for approval apart", async () => {
  answer({ "/admin/dashboard": { ...data, dues: { ...data.dues, awaiting_approval_cents: 4_000 } } });

  await show();

  const ring = within(screen.getByRole("heading", { name: "Dues Collection Overview" }).closest("section")!);
  expect(ring.getByText("78%")).toBeTruthy();
  expect(ring.getByText("$12,450.00")).toBeTruthy();
  expect(ring.getByText("$3,550.00")).toBeTruthy();
  expect(ring.getByText("$16,000.00")).toBeTruthy();
  expect(ring.getByText(/\$40\.00 more is recorded and waiting/)).toBeTruthy();
  expect(ring.getByRole("img").getAttribute("aria-label")).toBe("78% of what was charged is collected");
});

test("nothing charged and nothing recorded show plainly, without dividing by zero", async () => {
  answer({
    "/admin/dashboard": {
      ...data,
      dues: { collected_cents: 0, charged_cents: 0, pending_cents: 0, percent_collected: null, awaiting_approval_cents: 0, hidden_small_group: false },
      attendance: { rate_percent: null, meetings: 0, marked: 0, present: 0 },
      growth: [],
      best_meetings: [],
      activities: [],
    },
  });

  await show();

  expect(screen.getByRole("img", { name: "Nothing charged in this range" })).toBeTruthy();
  expect(screen.getByText("Nothing charged in this range")).toBeTruthy();
  expect(screen.getByText("No months to show in this range.")).toBeTruthy();
  expect(screen.getByText("No attendance has been recorded in this range.")).toBeTruthy();
  expect(screen.getByText("Nothing happened in this range.")).toBeTruthy();
  expect(screen.getByText("0 meetings held")).toBeTruthy();
});

test("a small group's totals are not shown, only what was collected", async () => {
  answer({
    "/admin/dashboard": {
      ...data,
      dues: { collected_cents: 5_000, charged_cents: null, pending_cents: null, percent_collected: null, awaiting_approval_cents: null, hidden_small_group: true },
    },
  });

  await show();

  const ring = within(screen.getByRole("heading", { name: "Dues Collection Overview" }).closest("section")!);
  expect(ring.getByText("$50.00")).toBeTruthy();
  expect(ring.queryByText("Pending")).toBeNull();
  expect(ring.queryByText("Total Goal")).toBeNull();
  expect(ring.getByText(/fewer than 5 members were charged/)).toBeTruthy();
  expect(ring.getByRole("img").getAttribute("aria-label")).toBe("Not shown for a small group");
  expect(screen.getByText("Percentage not shown for a small group")).toBeTruthy();
});

test("a range the page cannot use falls back to this year and says so", async () => {
  await show({ from: "2026-03-31", to: "2026-02-01" });
  expect(screen.getByText(/could not be used, so this year is shown/)).toBeTruthy();

  cleanup();
  await show({ from: "2026-02-01", to: "2026-03-31" });
  expect(screen.queryByText(/could not be used/)).toBeNull();
  cleanup();
  await show();
  expect(screen.queryByText(/could not be used/)).toBeNull();
});

test("a long range names the year on its month labels and labels only some of them", async () => {
  const growth = Array.from({ length: 30 }, (_, index) => ({ month: `${2024 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`, members: 100 + index }));
  answer({ "/admin/dashboard": { ...data, growth } });

  await show();

  const svg = within(screen.getByRole("heading", { name: "Membership Growth" }).closest("section")!).getByRole("img");
  const labels = Array.from(svg.querySelectorAll("text")).map((text) => text.textContent);
  expect(labels).toContain("Jan 24");
  expect(svg.querySelectorAll("circle")).toHaveLength(30);
  expect(svg.querySelectorAll("text").length).toBeLessThan(30);
});

test("best attended meetings come with the number present and a bar sized to the most", async () => {
  await show();

  const list = within(screen.getByRole("heading", { name: "Best Attended Meetings" }).closest("section")!);
  expect(list.getByText("80 present")).toBeTruthy();
  const bars = Array.from(list.getAllByRole("listitem")).map((item) => (item.querySelector("div > div") as HTMLElement).style.width);
  expect(bars).toEqual(["100%", "50%"]);
  expect(list.getByText(/Money per event is not recorded/)).toBeTruthy();
});

test("recent activities say who paid and how much, and never what anyone owes", async () => {
  const { container } = await show();

  const feed = within(screen.getByRole("heading", { name: "Recent Activities" }).closest("section")!);
  expect(feed.getByText("Dues payment received from John N. ($50.00)")).toBeTruthy();
  expect(feed.getByText("New member registered: Ada M.")).toBeTruthy();
  expect(feed.getByText("Attendance recorded for July meeting")).toBeTruthy();
  expect(feed.getByText("Event published: Yam Festival")).toBeTruthy();
  expect(feed.getByText("Album published: Festival photos")).toBeTruthy();
  expect(feed.getByText("Sponsor published: Ada Foods")).toBeTruthy();
  expect(feed.getByText("Jul 15, 2026")).toBeTruthy();
  for (const word of ["owes", "owed", "balance", "outstanding"]) expect(container.textContent!.toLowerCase()).not.toContain(word);
});

test("gallery highlights show the newest covers from their stored sizes, and upcoming events link to their pages", async () => {
  await show();

  const gallery = within(screen.getByRole("heading", { name: "Gallery Highlights" }).closest("section")!);
  expect(gallery.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/gallery", "/gallery/a1", "/gallery/a2"]);
  expect(gallery.getAllByRole("link")[1].querySelector("img")!.getAttribute("src")).toBe("https://media.example/media-public/a.webp");
  const upcoming = within(screen.getByRole("heading", { name: "Upcoming Events" }).closest("section")!);
  expect(upcoming.getByRole("link", { name: "Town Hall Meeting" }).getAttribute("href")).toBe("/events/e1");
});

test("no albums and no events are said plainly", async () => {
  answer({ "/galleries": { items: [], total: 0, limit: 4, offset: 0 }, "/events": { items: [], total: 0, limit: 3, offset: 0 } });

  await show();

  expect(screen.getByText("No albums are published yet.")).toBeTruthy();
  expect(screen.getByText("Nothing is scheduled yet.")).toBeTruthy();
});

test("when the figures cannot be loaded the page says so and the rest still shows", async () => {
  answer({ "/admin/dashboard": new Error("down") });

  await show();

  expect(screen.getByRole("alert").textContent).toMatch(/could not be loaded/);
  expect(screen.getByRole("region", { name: "Date range" })).toBeTruthy();
});

test("range rules: presets, custom dates, and anything odd falls back to this year", () => {
  const today = "2026-12-29";
  expect(rangeFrom({}, today)).toEqual({ preset: "year", start: "2026-01-01", end: today });
  expect(rangeFrom({ range: "30d" }, today)).toEqual({ preset: "30d", start: "2026-11-30", end: today });
  expect(rangeFrom({ range: "last-year" }, today)).toEqual({ preset: "last-year", start: "2025-01-01", end: "2025-12-31" });
  expect(rangeFrom({ from: "2026-02-01", to: "2026-03-31" }, today).preset).toBe("custom");
  for (const bad of [
    { from: "2026-03-31", to: "2026-02-01" },
    { from: "2026-02-30", to: "2026-03-01" },
    { from: "1999-01-01", to: "2026-03-01" },
    { from: "2000-01-01", to: "2012-01-01" },
    { from: "9999-12-31", to: "9999-12-31" },
    { from: "2026-01-01", to: "2100-01-01" },
    { from: "../etc", to: "x" },
    { range: "forever" },
  ]) {
    expect(rangeFrom(bad, today).preset).toBe("year");
  }
  expect(PRESETS.map((preset) => rangeQuery({ preset: preset.value, start: "", end: "" }))).toEqual(["", "?range=30d", "?range=last-year"]);
  expect(rangeText({ preset: "year", start: "2026-01-01", end: "2026-07-15" })).toBe("Jan 1, 2026 - Jul 15, 2026");
});

test("line points stay inside the box, and one point sits in the middle", () => {
  const points = linePoints([10, 20, 30], 400, 200);
  expect(points[0]).toEqual({ x: 24, y: 176 });
  expect(points[2]).toEqual({ x: 376, y: 24 });
  expect(linePoints([5], 400, 200)).toEqual([{ x: 200, y: 100 }]);
  expect(linePoints([7, 7], 400, 200).map((point) => point.y)).toEqual([100, 100]);
  expect(linePoints([], 400, 200)).toEqual([]);
});
