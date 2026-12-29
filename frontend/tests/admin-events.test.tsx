import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AdminEventDetail, Me } from "@/api/types";
import { fromZonedInput, toZonedInput } from "@/lib/zoned-time";

const ID = "11111111-2222-3333-4444-555555555555";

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
  useRouter: () => ({ push: vi.fn() }),
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

import AdminPage from "@/app/admin/page";
import DetailPage from "@/app/admin/events/[id]/page";
import { choosePicture, publishEvent, removePicture, saveEvent } from "@/app/admin/events/actions";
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
  image_path: null,
  picture: null,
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
  await expect(AdminPage()).rejects.toThrow("redirect:/admin/audit");

  me = officer(["roles.confirm"]);
  await expect(AdminPage()).rejects.toThrow("redirect:/admin/roles");

  me = officer(["settings.manage"]);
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

const saved = { status: 200, data: { id: ID, status: "draft", version: "v2" } };

test("a new event is sent in UTC and opens as a draft", async () => {
  postFor.mockResolvedValue({ ...saved, status: 201 });

  await expect(saveEvent({}, form(typed))).rejects.toThrow(`redirect:/admin/events/${ID}?notice=created`);

  expect(postFor).toHaveBeenCalledWith("/admin/events", "t", {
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
  expect(postFor).not.toHaveBeenCalled();
});

test.each([
  [409, /Someone else changed/],
  [422, /could not be saved/],
  [403, /Please try again/],
])("a save answered with %i keeps what was typed and ", async (status, message) => {
  postFor.mockResolvedValue({ status, data: null });

  const state = await saveEvent({}, form({ ...typed, id: ID, version: event.version }));

  expect(state.error).toMatch(message);
  expect(state.values?.title).toBe("Festival");
  expect(postFor.mock.calls[0][0]).toBe(`/admin/events/${ID}`);
  expect(postFor.mock.calls[0][2].version).toBe(event.version);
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
  expect(postFor).not.toHaveBeenCalled();
});

const PICTURE_ID = "99999999-8888-7777-6666-555555555555";
const image = (overrides = {}) => ({
  id: PICTURE_ID,
  purpose: "event" as const,
  status: "ready" as const,
  width: 1280,
  height: 960,
  mime_type: "image/webp",
  size_bytes: 1000,
  alt_text: "Children in costume",
  decorative: false,
  focal_x: 0.5,
  focal_y: 0.5,
  owner_member_id: null,
  created_at: "2098-01-01T00:00:00Z",
  variants: [{ id: "aaaaaaaa-1111-2222-3333-444444444444", format: "webp", width: 640, height: 480, bytes: 500, path: "/x" }],
  can_change: true,
  ...overrides,
});
const showWith = async (detail: object, library: unknown[] = []) => {
  get.mockImplementation(async (path: string) => (path === "/event-categories" ? [] : path === "/media/images" ? { items: library, total: library.length } : { ...event, ...detail }));
  await showDetail();
};

test("choosing a library picture asks for it with the version on screen, then says so", async () => {
  postFor.mockResolvedValue({ status: 200, data: { id: ID, status: "draft", version: "v3" } });

  await expect(choosePicture(form({ id: ID, version: "v2", asset: PICTURE_ID }))).rejects.toThrow(`redirect:/admin/events/${ID}?notice=pictureSet`);

  expect(postFor).toHaveBeenCalledWith(`/admin/events/${ID}/picture`, "t", { version: "v2", asset_id: PICTURE_ID });
});

test.each([
  [409, "changed"],
  [422, "needsDescription"],
  [404, "pictureGone"],
  [503, "noStorage"],
  [500, "failed"],
])("a picture answered with %i says %s", async (status, notice) => {
  postFor.mockResolvedValue({ status, data: null });

  await expect(choosePicture(form({ id: ID, version: "v2", asset: PICTURE_ID }))).rejects.toThrow(`?notice=${notice}`);
});

test("a picture that is not an id never reaches the API", async () => {
  await expect(choosePicture(form({ id: ID, version: "v2", asset: "../me" }))).rejects.toThrow("?notice=pictureGone");
  await expect(choosePicture(form({ id: "../me", version: "v2", asset: PICTURE_ID }))).rejects.toThrow("redirect:/admin/events");
  expect(postFor).not.toHaveBeenCalled();
});

test("removing the picture sends the version on screen", async () => {
  post.mockResolvedValue(200);

  await expect(removePicture(form({ id: ID, version: "v2" }))).rejects.toThrow("?notice=pictureRemoved");

  expect(post).toHaveBeenCalledWith(`/admin/events/${ID}/image/delete`, "t", { version: "v2" });
});

test("publishing without a description on the picture says what is missing", async () => {
  post.mockResolvedValue(422);

  await expect(publishEvent(form({ id: ID, version: "v1" }))).rejects.toThrow("?notice=needsDescription");
});

test("the event page shows the chosen picture in each frame, with the library to choose from", async () => {
  const other = image({ id: "bbbbbbbb-1111-2222-3333-444444444444" });
  await showWith({ picture: image() }, [image(), other]);

  const frames = screen.getAllByRole("img").map((node) => node.getAttribute("src"));
  expect(frames.length).toBeGreaterThanOrEqual(2);
  expect(frames[0]).toBe(`/admin/images/file/${PICTURE_ID}/aaaaaaaa-1111-2222-3333-444444444444`);
  expect(screen.getByText("Events list and event page")).toBeTruthy();
  expect(screen.getByText("Home page")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Remove picture" })).toBeTruthy();
  // The picture in use is not offered again; the other one is.
  expect(screen.getAllByRole("button", { name: "Use this picture" })).toHaveLength(1);
  expect(screen.queryByText(/has no description yet/)).toBeNull();
});

test("a picture with no description is flagged, as the event cannot be published with it", async () => {
  await showWith({ picture: image({ alt_text: null }) });

  expect(screen.getByRole("status").textContent).toMatch(/no description yet/);
});

test("an older picture is shown with a note, and can be replaced", async () => {
  process.env.MEDIA_BASE_URL = "https://media.example";
  await showWith({ image_path: "event-images/old.jpg" });

  expect(screen.getAllByRole("img")[0].getAttribute("src")).toBe("https://media.example/event-images/old.jpg");
  expect(screen.getByText(/added the old way/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Remove picture" })).toBeTruthy();
});

test("someone who may only look sees the picture and no way to change it", async () => {
  me = officer(["view.all"]);
  await showWith({ picture: image(), can_edit: false, can_publish: false, can_delete: false });

  expect(screen.getAllByRole("img").length).toBeGreaterThan(0);
  expect(screen.queryByRole("button")).toBeNull();
});
