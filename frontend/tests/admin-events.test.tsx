import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AdminEventDetail, Me } from "@/api/types";
import { fromZonedInput, toZonedInput } from "@/lib/zoned-time";

const ID = "11111111-2222-3333-4444-555555555555";

let me: Me;
vi.mock("@/services/session", () => ({ getMe: async () => me, accessToken: async () => "t" }));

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

import AdminPage from "@/app/admin/page";
import DetailPage from "@/app/admin/events/[id]/page";
import { publishEvent, saveEvent } from "@/app/admin/events/actions";
import ListPage from "@/app/admin/events/page";

const officer = (permissions: string[]): Me => ({
  id: "me",
  email: "officer@example.org",
  roles: ["SECRETARY"],
  permissions,
  mfa_required: true,
  mfa_verified: true,
});

const event: AdminEventDetail = {
  id: ID,
  title: "New Yam Festival",
  location: "Forest Park",
  description: "All are welcome.",
  starts_at: "2098-09-01T17:00:00Z",
  ends_at: "2098-09-01T22:00:00Z",
  status: "draft",
  categories: ["cultural"],
  version: "2098-01-01T00:00:00.123456Z",
  can_edit: true,
  can_publish: true,
  can_cancel: false,
  can_delete: true,
};

const typed = { title: "Festival", location: "Park", description: "Welcome", starts: "2098-09-01T12:00", ends: "2098-09-01T17:00" };

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const showDetail = async () => render(await DetailPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({}) }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["content.manage"]);
  get.mockImplementation(async (path: string) => (path === "/event-categories" ? [{ code: "cultural", name: "Cultural Events" }] : event));
});

test.each([
  ["2026-07-04T12:00", "2026-07-04T17:00:00.000Z"],
  ["2026-12-04T12:00", "2026-12-04T18:00:00.000Z"],
  // The hour that happens twice in autumn means the first one.
  ["2026-11-01T01:30", "2026-11-01T06:30:00.000Z"],
])("%s in St. Louis is %s, and back again", (local, iso) => {
  expect(fromZonedInput(local)).toBe(iso);
  expect(toZonedInput(iso)).toBe(local);
});

test("a time that does not exist is refused", () => {
  expect([fromZonedInput("2026-03-08T02:30"), fromZonedInput("2026-13-01T10:00"), fromZonedInput("tomorrow")]).toEqual([null, null, null]);
});

test("the portal opens the first section the person may use", async () => {
  me = officer(["content.manage"]);
  await expect(AdminPage()).rejects.toThrow("redirect:/admin/events");

  me = officer(["members.read"]);
  await expect(AdminPage()).rejects.toThrow("redirect:/admin/applications");

  me = officer(["audit.read"]);
  render(await AdminPage());
  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
});

test("someone without the permission is not shown events, and none are asked for", async () => {
  me = officer(["members.read"]);

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("a reader sees the list without the way to add one, and the section is highlighted", async () => {
  me = officer(["view.all"]);
  get.mockResolvedValue({ items: [event], total: 1, limit: 20, offset: 0 });

  render(await ListPage({ searchParams: Promise.resolve({ view: "drafts" }) }));

  expect(get.mock.calls[0][1].toString()).toBe("view=drafts&limit=20&offset=0");
  expect(screen.queryByRole("link", { name: "Add Event" })).toBeNull();
  expect(screen.getByRole("link", { name: "Events Management" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: "Membership Applications" }).getAttribute("aria-current")).toBeNull();
});

test("a draft can be edited in St. Louis time, published and deleted", async () => {
  await showDetail();

  expect((screen.getByLabelText("Starts (St. Louis time)") as HTMLInputElement).value).toBe("2098-09-01T12:00");
  expect((screen.getByLabelText("Cultural Events") as HTMLInputElement).checked).toBe(true);
  expect(screen.getByRole("button", { name: "Publish Event" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Yes, Delete the Draft" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Yes, Cancel the Event" })).toBeNull();
});

test("a reader of one event gets no form and no buttons", async () => {
  me = officer(["view.all"]);
  get.mockImplementation(async (path: string) =>
    path === "/event-categories" ? [] : { ...event, can_edit: false, can_publish: false, can_delete: false },
  );

  await showDetail();

  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText("All are welcome.")).toBeTruthy();
});

test("a new event is sent in UTC and saved as a draft", async () => {
  post.mockResolvedValue(201);

  await expect(saveEvent({}, form(typed))).rejects.toThrow("redirect:/admin/events?view=drafts&notice=created");

  expect(post).toHaveBeenCalledWith("/admin/events", "t", {
    title: "Festival",
    location: "Park",
    description: "Welcome",
    categories: [],
    starts_at: "2098-09-01T17:00:00.000Z",
    ends_at: "2098-09-01T22:00:00.000Z",
  });
});

test.each([
  [{ ...typed, title: " " }, /Fill in/],
  [{ ...typed, starts: "2026-03-08T02:30" }, /Check the dates/],
  [{ ...typed, ends: "2098-09-01T11:00" }, /cannot end before/],
])("a bad form says why and keeps what was typed", async (values, message) => {
  const state = await saveEvent({}, form(values));

  expect(state.error).toMatch(message);
  expect(state.values?.location).toBe("Park");
  expect(post).not.toHaveBeenCalled();
});

test.each([
  [409, /Someone else changed/],
  [422, /could not be saved/],
  [403, /Please try again/],
])("a save answered with %i keeps what was typed", async (status, message) => {
  post.mockResolvedValue(status);

  const state = await saveEvent({}, form({ ...typed, id: ID, version: event.version }));

  expect(state.error).toMatch(message);
  expect(state.values?.title).toBe("Festival");
  expect(post.mock.calls[0][0]).toBe(`/admin/events/${ID}`);
  expect(post.mock.calls[0][2].version).toBe(event.version);
});

test("publishing sends the version on screen, and a conflict says so", async () => {
  post.mockResolvedValue(409);

  await expect(publishEvent(form({ id: ID, version: event.version }))).rejects.toThrow("?notice=changed");
  expect(post).toHaveBeenCalledWith(`/admin/events/${ID}/publish`, "t", { version: event.version });
});

test("an id that is not an id never reaches the API", async () => {
  await expect(publishEvent(form({ id: "../me" }))).rejects.toThrow("redirect:/admin/events");
  await expect(saveEvent({}, form({ ...typed, id: "../me" }))).rejects.toThrow("redirect:/admin/events");
  expect(post).not.toHaveBeenCalled();
});
