import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AdminEventDetail, Me } from "@/api/types";
import { EventForm } from "@/components/admin/EventForm";
import { fromZonedInput, toZonedInput } from "@/lib/zoned-time";

const ID = "11111111-2222-3333-4444-555555555555";

let me: Me;
vi.mock("@/services/session", () => ({ getMe: async () => me, accessToken: async () => "t" }));

const get = vi.fn();
const post = vi.fn();
const postFor = vi.fn();
const upload = vi.fn();
vi.mock("@/services/api", () => ({
  get: (...args: unknown[]) => get(...args),
  post: (...args: unknown[]) => post(...args),
  postFor: (...args: unknown[]) => postFor(...args),
  upload: (...args: unknown[]) => upload(...args),
}));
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
  image_path: null,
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
const withPicture = (values: Record<string, string>, bytes = 10) => {
  const data = form(values);
  data.set("image", new File([new Uint8Array(bytes)], "photo.jpg", { type: "image/jpeg" }));
  return data;
};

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
  expect(upload).not.toHaveBeenCalled();
});

test("a chosen picture follows the text, with the version that save produced", async () => {
  postFor.mockResolvedValue({ ...saved, status: 201 });
  upload.mockResolvedValue(saved);

  await expect(saveEvent({}, withPicture(typed))).rejects.toThrow("?notice=created");

  expect(upload.mock.calls[0][0]).toBe(`/admin/events/${ID}/image?version=v2`);
});

test.each([
  [422, "badPicture"],
  [503, "noPicture"],
])("a picture refused with %i leaves the event saved and says so", async (status, notice) => {
  postFor.mockResolvedValue(saved);
  upload.mockResolvedValue({ status, data: null });

  await expect(saveEvent({}, withPicture({ ...typed, id: ID, version: "v1" }))).rejects.toThrow(`?notice=${notice}`);
});

test("removing the picture is its own change after the save", async () => {
  postFor.mockResolvedValue(saved);
  post.mockResolvedValue(200);

  await expect(saveEvent({}, form({ ...typed, id: ID, version: "v1", remove_image: "on" }))).rejects.toThrow("?notice=saved");

  expect(post).toHaveBeenCalledWith(`/admin/events/${ID}/image/delete`, "t", { version: "v2" });
});

test("an oversized picture saves nothing and asks for it again", async () => {
  const state = await saveEvent({}, withPicture(typed, 5 * 1024 * 1024 + 1));

  expect(state.error).toMatch(/5 MB or smaller.*Choose the picture again/);
  expect(postFor).not.toHaveBeenCalled();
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
])("a save answered with %i keeps what was typed and sends no picture", async (status, message) => {
  postFor.mockResolvedValue({ status, data: null });

  const state = await saveEvent({}, withPicture({ ...typed, id: ID, version: event.version }));

  expect(state.error).toMatch(message);
  expect(state.values?.title).toBe("Festival");
  expect(postFor.mock.calls[0][0]).toBe(`/admin/events/${ID}`);
  expect(postFor.mock.calls[0][2].version).toBe(event.version);
  expect(upload).not.toHaveBeenCalled();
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

test("a chosen picture is shown in both frames before anything is sent", () => {
  URL.createObjectURL = vi.fn(() => "blob:chosen");
  URL.revokeObjectURL = vi.fn();
  render(<EventForm categories={[]} />);
  const field = screen.getByLabelText("Choose a picture (optional)");
  const pick = (bytes: number) => fireEvent.change(field, { target: { files: [new File([new Uint8Array(bytes)], "a.jpg", { type: "image/jpeg" })] } });

  expect(screen.queryByRole("img")).toBeNull();
  pick(10);
  expect(screen.getAllByRole("img").map((image) => image.getAttribute("src"))).toEqual(["blob:chosen", "blob:chosen"]);
  expect(screen.getByText(/1200 × 900/)).toBeTruthy();
  expect(upload).not.toHaveBeenCalled();

  pick(5 * 1024 * 1024 + 1);
  expect(screen.queryByRole("img")).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:chosen");
});

const stored = { id: ID, version: "v1", title: "T", location: "L", description: "D", starts: "2098-09-01T12:00", ends: "2098-09-01T13:00", categories: [] };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const removal = (container: HTMLElement) => container.querySelector('input[name="remove_image"]');

test("a saved picture can be marked for deletion and kept again before saving", () => {
  const { container } = render(<EventForm categories={[]} event={{ ...stored, hasImage: true, imageUrl: "https://media.example/a.jpg" }} />);
  expect(removal(container)).toBeNull();

  click("Delete picture");
  expect(removal(container)).toBeTruthy();
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByRole("status").textContent).toMatch(/when you save/);

  click("Keep the picture");
  expect(removal(container)).toBeNull();
  expect(screen.getAllByRole("img")).toHaveLength(2);
});

test("a chosen file can be cleared, which brings the saved picture back", () => {
  URL.createObjectURL = vi.fn(() => "blob:chosen");
  URL.revokeObjectURL = vi.fn();
  render(<EventForm categories={[]} event={{ ...stored, hasImage: true, imageUrl: "https://media.example/a.jpg" }} />);
  const field = screen.getByLabelText("Replace it with") as HTMLInputElement;
  fireEvent.change(field, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });
  expect(screen.queryByRole("button", { name: "Delete picture" })).toBeNull();

  click("Clear chosen picture");

  expect(field.value).toBe("");
  expect(screen.getAllByRole("img")[0].getAttribute("src")).toBe("https://media.example/a.jpg");
  expect(screen.getByRole("button", { name: "Delete picture" })).toBeTruthy();
});
