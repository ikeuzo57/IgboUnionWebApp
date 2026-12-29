import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AdminAlbumDetail, AdminAlbumPage, EventChoices, Me } from "@/api/types";

const ID = "11111111-2222-3333-4444-555555555555";
const PHOTO = "99999999-2222-3333-4444-555555555555";
const SECOND = "88888888-2222-3333-4444-555555555555";
const EVENT = "77777777-2222-3333-4444-555555555555";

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
const refresh = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
  useRouter: () => ({ refresh, push }),
}));

import AlbumPage from "@/app/admin/gallery/[id]/page";
import { addAlbumPhoto, deleteAlbum, movePhoto, publishStep, removePhoto, saveAlbum, unpublishStep, updatePhoto, useLibraryPhoto, withdrawStep } from "@/app/admin/gallery/actions";
import ListPage from "@/app/admin/gallery/page";
import NewPage from "@/app/admin/gallery/new/page";
import { AlbumPhotoUploader } from "@/components/admin/AlbumPhotoUploader";
import { PublishAlbum } from "@/components/admin/PublishAlbum";
import { albumViewFrom } from "@/content/admin-gallery";
import { visibleSections } from "@/lib/portal";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["SECRETARY"], permissions, mfa_required: true, mfa_verified: true });

const photo = { id: PHOTO, storage_key: "gallery-photos/a.jpg", thumb_key: "gallery-photos/a-t.jpg", alt_text: "Dancers <b>in red</b>", caption: "Opening", width: 1600, height: 800, picture: null };
const second = { ...photo, id: SECOND, storage_key: "gallery-photos/b.jpg", thumb_key: null, alt_text: "Drummers", caption: null };
const album: AdminAlbumDetail = {
  id: ID,
  title: "Yam Festival",
  category: "events",
  status: "draft",
  published_at: null,
  event_id: EVENT,
  version: "2026-12-26T10:00:00Z",
  photos: [photo, second],
  max_photos: 100,
  can_manage: true,
  can_publish: true,
  can_unpublish: false,
  can_delete: true,
  public_copies_left: 0,
};
const list: AdminAlbumPage = {
  items: [{ id: ID, title: "Yam Festival", category: "events", status: "draft", published_at: null, event_id: null, photo_count: 2, cover: photo }],
  total: 1,
  limit: 20,
  offset: 0,
};
const events: EventChoices = { items: [{ id: EVENT, title: "Yam Festival 2026", starts_at: "2026-09-01T00:00:00Z" }] };

const form = (values: Record<string, string | Blob>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const showAlbum = async (query: Record<string, string> = {}) => render(await AlbumPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(query) }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MEDIA_BASE_URL", "https://files.example.org/storage/v1/object/public");
  me = officer(["content.manage"]);
  get.mockImplementation(async (path: string) => (path === "/admin/galleries" ? list : path === "/admin/galleries/events" ? events : album));
});

test("gallery management is offered to those who manage or read content, and to nobody else", () => {
  expect(visibleSections(["content.manage"]).map((s) => s.href)).toContain("/admin/gallery");
  expect(visibleSections(["view.all"]).map((s) => s.href)).toContain("/admin/gallery");
  for (const permissions of [["dues.manage"], ["attendance.manage"], ["members.read"], ["messages.manage"]]) {
    expect(visibleSections(permissions).map((s) => s.href)).not.toContain("/admin/gallery");
  }
});

test("the status filter falls back safely", () => {
  expect(albumViewFrom("draft")).toBe("draft");
  expect(albumViewFrom("x")).toBe("all");
  expect(albumViewFrom(undefined)).toBe("all");
});

test("the list shows albums with their status and the small copy of the cover", async () => {
  render(await ListPage({ searchParams: Promise.resolve({ view: "draft", page: "1" }) }));

  const params = get.mock.calls[0][1] as URLSearchParams;
  expect(Object.fromEntries(params)).toMatchObject({ status: "draft", limit: "20", offset: "0" });
  expect(screen.getByText("Yam Festival")).toBeTruthy();
  expect(screen.getByText("Draft")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Add Album" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open Yam Festival" }).getAttribute("href")).toBe(`/admin/gallery/${ID}`);
  expect(document.querySelector("img")!.getAttribute("src")).toBe("https://files.example.org/storage/v1/object/public/gallery-photos/a-t.jpg");
});

test("a reader sees the albums but is not offered anything to change", async () => {
  me = officer(["view.all"]);
  render(await ListPage({ searchParams: Promise.resolve({}) }));
  expect(screen.queryByRole("link", { name: "Add Album" })).toBeNull();
  cleanup();

  get.mockResolvedValue({ ...album, can_manage: false, can_publish: false, can_unpublish: false, can_delete: false });
  await showAlbum();
  expect(screen.queryByRole("button", { name: "Publish Album" })).toBeNull();
  expect(screen.queryByText("Add photos")).toBeNull();
  expect(screen.queryByRole("button", { name: "Save Photo" })).toBeNull();
  expect(screen.getByText("Drummers")).toBeTruthy();
  cleanup();

  render(await NewPage());
  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
});

test("someone without permission is told so and nothing is asked for", async () => {
  me = officer(["dues.manage"]);

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("the new album form offers the five categories and the events, with none required", async () => {
  render(await NewPage());

  const categories = within(screen.getByLabelText("Category")).getAllByRole("option").map((option) => option.textContent);
  expect(categories).toContain("Youth Programs");
  expect(categories).toHaveLength(6);
  expect(within(screen.getByLabelText(/Event/)).getByRole("option", { name: /Yam Festival 2026/ })).toBeTruthy();
  expect(within(screen.getByLabelText(/Event/)).getByRole("option", { name: "Not linked to an event" })).toBeTruthy();
});

test("an album's page shows its photos in order, with the cover, and what can be done", async () => {
  await showAlbum();

  const photos = screen.getByRole("heading", { name: "Photos" }).closest("section")!;
  expect(within(photos).getByText("Photo 1 (the cover)")).toBeTruthy();
  expect(within(photos).getByText("Photo 2")).toBeTruthy();
  expect((within(photos).getByLabelText("Move photo 1 up") as HTMLButtonElement).disabled).toBe(true);
  expect((within(photos).getByLabelText("Move photo 2 down") as HTMLButtonElement).disabled).toBe(true);
  expect((within(photos).getByLabelText("Move photo 1 down") as HTMLButtonElement).disabled).toBe(false);
  // What an officer typed is shown as plain text, never as markup.
  expect((within(photos).getAllByLabelText(/^Description/)[0] as HTMLInputElement).value).toBe("Dancers <b>in red</b>");
  expect(screen.getByRole("button", { name: "Publish Album" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Yes, Delete the Album" })).toBeTruthy();
});

test("a published album offers unpublishing and cannot be deleted", async () => {
  get.mockResolvedValue({ ...album, status: "published", can_publish: false, can_unpublish: true, can_delete: false });

  await showAlbum();

  expect(screen.getByRole("button", { name: "Unpublish Album" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Yes, Delete the Album" })).toBeNull();
  expect(screen.getByRole("link", { name: "See it on the Gallery" }).getAttribute("href")).toBe(`/gallery/${ID}`);
});

test("an empty draft says what it needs before it can be published", async () => {
  get.mockResolvedValue({ ...album, photos: [], can_publish: false });

  await showAlbum();

  expect(screen.getByText("To publish this album, add at least one photo.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Publish Album" })).toBeNull();
});

test("an odd notice name in the address shows no notice", async () => {
  await showAlbum({ notice: "constructor" });
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("an address that is not an album id is not found", async () => {
  await expect(AlbumPage({ params: Promise.resolve({ id: "nope" }), searchParams: Promise.resolve({}) })).rejects.toThrow("not-found");
  expect(get).not.toHaveBeenCalled();
});

test("creating an album sends the category and the optional event and goes to its page", async () => {
  postFor.mockResolvedValue({ status: 201, data: { id: ID, version: "v" } });

  await expect(saveAlbum({}, form({ title: "Yam Festival", category: "events", event_id: "" }))).rejects.toThrow(`redirect:/admin/gallery/${ID}?notice=created`);

  expect(postFor).toHaveBeenCalledWith("/admin/galleries", "t", { title: "Yam Festival", category: "events", event_id: null });
});

test("an album form with something wrong keeps what was typed", async () => {
  const typed = { title: "", category: "events", event_id: "" };
  const state = await saveAlbum({}, form(typed));
  expect(state.error).toMatch(/title/);
  expect(state.values).toEqual(typed);

  expect((await saveAlbum({}, form({ ...typed, title: "x".repeat(201) }))).error).toMatch(/200 characters/);
  expect((await saveAlbum({}, form({ ...typed, title: "T", category: "nope" }))).error).toMatch(/category/i);
  expect((await saveAlbum({}, form({ ...typed, title: "T", event_id: "nope" }))).error).toMatch(/could not be saved/);
  expect(postFor).not.toHaveBeenCalled();
});

test("an album changed by someone else meanwhile is explained and nothing is lost", async () => {
  postFor.mockResolvedValue({ status: 409, data: null });
  const typed = { id: ID, version: "old", title: "Mine", category: "events", event_id: "" };

  const state = await saveAlbum({}, form(typed));

  expect(state.error).toMatch(/Someone else changed/);
  expect(state.values?.title).toBe("Mine");
  expect(postFor).toHaveBeenCalledWith(`/admin/galleries/${ID}`, "t", { title: "Mine", category: "events", event_id: null, version: "old" });
});

const step = (done: boolean, remaining: number, total = 7, files_left = 0) => ({ status: 200, data: { done, remaining, total, version: "v9", files_left } });

test("publishing sends the version on screen and answers how many photos are left", async () => {
  postFor.mockResolvedValueOnce(step(false, 4)).mockResolvedValueOnce(step(true, 0));

  expect(await publishStep(form({ id: ID, version: "v1" }))).toEqual({ ok: true, done: false, remaining: 4, total: 7, version: "v9", filesLeft: 0 });
  expect(postFor).toHaveBeenCalledWith(`/admin/galleries/${ID}/publish`, "t", { version: "v1" }, true);
  expect(await publishStep(form({ id: ID, version: "v1" }))).toMatchObject({ ok: true, done: true });
});

test("taking an album down and clearing its public copies are separate steps", async () => {
  postFor.mockResolvedValue(step(false, 3));

  await unpublishStep(form({ id: ID, version: "v2" }));
  await withdrawStep(form({ id: ID }));

  expect(postFor).toHaveBeenNthCalledWith(1, `/admin/galleries/${ID}/unpublish`, "t", { version: "v2" }, true);
  expect(postFor).toHaveBeenNthCalledWith(2, `/admin/galleries/${ID}/withdraw`, "t", {}, true);
});

test.each([
  [409, /Someone else changed this album/],
  [422, /at least one photo/],
  [503, /media-public/],
  [401, /signed out/],
  [500, /could not be done/],
])("a step the API answers %i with is explained", async (status, message) => {
  postFor.mockResolvedValue({ status, data: null });

  expect(await publishStep(form({ id: ID, version: "v" }))).toMatchObject({ ok: false, error: expect.stringMatching(message) });
});

test("a step for something that is not an album never reaches the API", async () => {
  expect(await publishStep(form({ id: "nope", version: "v" }))).toMatchObject({ ok: false });
  expect(postFor).not.toHaveBeenCalled();
});

test("deleting sends the version and says what happened", async () => {
  postFor.mockResolvedValueOnce({ status: 200, data: { id: ID } }).mockResolvedValueOnce({ status: 409, data: null });

  await expect(deleteAlbum(form({ id: ID, version: "v3" }))).rejects.toThrow("redirect:/admin/gallery?notice=deleted");
  await expect(deleteAlbum(form({ id: ID, version: "v3" }))).rejects.toThrow("?notice=changed");
  await expect(deleteAlbum(form({ id: "nope", version: "v" }))).rejects.toThrow("redirect:/admin/gallery");
});

test("publishing in steps shows progress, carries on until done and then opens the album", async () => {
  postFor.mockResolvedValueOnce(step(false, 4)).mockResolvedValueOnce(step(false, 1)).mockResolvedValueOnce(step(true, 0));
  render(<PublishAlbum id={ID} version="v1" mode="publish" />);

  fireEvent.click(screen.getByRole("button", { name: "Publish Album" }));

  await waitFor(() => expect(push).toHaveBeenCalledWith(`/admin/gallery/${ID}?notice=published`));
  expect(postFor).toHaveBeenCalledTimes(3);
  expect(postFor.mock.calls.every((call) => call[0] === `/admin/galleries/${ID}/publish`)).toBe(true);
});

test("a step that fails stops with the reason and can be pressed again", async () => {
  postFor.mockResolvedValueOnce(step(false, 4)).mockResolvedValueOnce({ status: 503, data: null });
  render(<PublishAlbum id={ID} version="v1" mode="publish" />);

  fireEvent.click(screen.getByRole("button", { name: "Publish Album" }));

  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/media-public/));
  expect(push).not.toHaveBeenCalled();
  expect((screen.getByRole("button", { name: "Publish Album" }) as HTMLButtonElement).disabled).toBe(false);
});

test("after the first unpublish step has worked, pressing again only carries on removing the copies", async () => {
  postFor.mockResolvedValueOnce(step(false, 5)).mockResolvedValueOnce({ status: 503, data: null }).mockResolvedValueOnce(step(true, 0));
  render(<PublishAlbum id={ID} version="v1" mode="unpublish" />);

  fireEvent.click(screen.getByRole("button", { name: "Unpublish Album" }));
  await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Unpublish Album" }));

  await waitFor(() => expect(push).toHaveBeenCalledWith(`/admin/gallery/${ID}?notice=unpublished`));
  expect(postFor.mock.calls.map((call) => call[0])).toEqual([`/admin/galleries/${ID}/unpublish`, `/admin/galleries/${ID}/withdraw`, `/admin/galleries/${ID}/withdraw`]);
});

test("files that storage would not delete are reported instead of a success", async () => {
  postFor.mockResolvedValueOnce(step(true, 0, 7, 2));
  render(<PublishAlbum id={ID} version="v1" mode="unpublish" />);

  fireEvent.click(screen.getByRole("button", { name: "Unpublish Album" }));

  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/would not delete some of its public files/));
  expect(push).not.toHaveBeenCalled();
  expect(refresh).toHaveBeenCalled();
});

test("a draft with public copies left offers to finish removing them", async () => {
  get.mockResolvedValue({ ...album, public_copies_left: 3 });
  await showAlbum();

  expect(screen.getByText(/3 photos of this draft still have public copies/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Finish Removing Public Copies (3)" })).toBeTruthy();
});

test("a draft with nothing left over offers nothing to finish", async () => {
  await showAlbum();

  expect(screen.queryByRole("button", { name: /Finish Removing/ })).toBeNull();
});

test("unpublishing hides the album, then clears the public copies a few at a time", async () => {
  postFor.mockResolvedValueOnce(step(false, 5)).mockResolvedValueOnce(step(true, 0));
  render(<PublishAlbum id={ID} version="v1" mode="unpublish" />);

  fireEvent.click(screen.getByRole("button", { name: "Unpublish Album" }));

  await waitFor(() => expect(push).toHaveBeenCalledWith(`/admin/gallery/${ID}?notice=unpublished`));
  expect(postFor.mock.calls.map((call) => call[0])).toEqual([`/admin/galleries/${ID}/unpublish`, `/admin/galleries/${ID}/withdraw`]);
});

test("a photo's description and caption are saved, and a description may be left empty", async () => {
  post.mockResolvedValue(200);

  await expect(updatePhoto(form({ id: ID, photo: PHOTO, alt_text: "Drummers", caption: "" }))).rejects.toThrow("?notice=photoSaved");
  expect(post).toHaveBeenCalledWith(`/admin/galleries/${ID}/photos/${PHOTO}`, "t", { alt_text: "Drummers", caption: null });
  // Left empty, the public page uses the album's title.
  await expect(updatePhoto(form({ id: ID, photo: PHOTO, alt_text: " ", caption: "" }))).rejects.toThrow("?notice=photoSaved");
  expect(post).toHaveBeenLastCalledWith(`/admin/galleries/${ID}/photos/${PHOTO}`, "t", { alt_text: null, caption: null });
});

test("moving and removing a photo name the photo and the direction", async () => {
  post.mockResolvedValue(204);

  await expect(movePhoto(form({ id: ID, photo: PHOTO, direction: "down" }))).rejects.toThrow("?notice=moved");
  expect(post).toHaveBeenCalledWith(`/admin/galleries/${ID}/photos/${PHOTO}/move`, "t", { direction: "down" });
  await expect(movePhoto(form({ id: ID, photo: PHOTO, direction: "sideways" }))).rejects.toThrow("redirect:/admin/gallery");
  await expect(removePhoto(form({ id: ID, photo: PHOTO }))).rejects.toThrow("?notice=removed");
  expect(post).toHaveBeenLastCalledWith(`/admin/galleries/${ID}/photos/${PHOTO}/delete`, "t", undefined);
  await expect(removePhoto(form({ id: ID, photo: "nope" }))).rejects.toThrow("?notice=refused");
});

test("removing the last photo of a published album is explained", async () => {
  post.mockResolvedValue(422);

  await expect(removePhoto(form({ id: ID, photo: PHOTO }))).rejects.toThrow("?notice=lastPhoto");
});

test("a caption or description with a line break is refused before it is sent", async () => {
  await expect(updatePhoto(form({ id: ID, photo: PHOTO, alt_text: "ok", caption: "a\rb" }))).rejects.toThrow("?notice=refused");
  await expect(updatePhoto(form({ id: ID, photo: PHOTO, alt_text: "two\rlines", caption: "" }))).rejects.toThrow("?notice=refused");
  expect(post).not.toHaveBeenCalled();
});

test("a photo from the library is added with the album and photo named, and a bad id never reaches the API", async () => {
  postFor.mockResolvedValue({ status: 201, data: { id: PHOTO, photo_count: 1 } });

  expect(await addAlbumPhoto(form({ id: ID, asset: PHOTO }))).toEqual({ ok: true });
  expect(postFor).toHaveBeenCalledWith(`/admin/galleries/${ID}/photos`, "t", { asset_id: PHOTO, caption: null }, true);
  expect(await addAlbumPhoto(form({ id: ID, asset: "../me" }))).toMatchObject({ ok: false });
  expect(await addAlbumPhoto(form({ id: "nope", asset: PHOTO }))).toMatchObject({ ok: false });
  expect(postFor).toHaveBeenCalledTimes(1);
});

test.each([
  [409, /full or was changed/],
  [404, /not available/],
  [503, /cannot be stored/],
  [401, /signed out/],
  [500, /could not be uploaded/],
])("adding a photo the API answers %i with is explained", async (status, message) => {
  postFor.mockResolvedValue({ status, data: null });

  expect(await addAlbumPhoto(form({ id: ID, asset: PHOTO }))).toMatchObject({ ok: false, error: expect.stringMatching(message) });
});

test("the library button adds the photo and says so", async () => {
  postFor.mockResolvedValueOnce({ status: 201, data: { id: PHOTO, photo_count: 1 } }).mockResolvedValueOnce({ status: 409, data: null });

  await expect(useLibraryPhoto(form({ id: ID, asset: PHOTO }))).rejects.toThrow(`redirect:/admin/gallery/${ID}?notice=photoAdded`);
  await expect(useLibraryPhoto(form({ id: ID, asset: PHOTO }))).rejects.toThrow("?notice=photoNotAdded");
});

const library = (id: string) => ({
  id,
  purpose: "gallery" as const,
  status: "ready" as const,
  width: 1600,
  height: 1067,
  mime_type: "image/webp",
  size_bytes: 1,
  alt_text: null,
  decorative: false,
  focal_x: 0.5,
  focal_y: 0.5,
  owner_member_id: null,
  created_at: "2026-12-01T00:00:00Z",
  variants: [{ id: "aaaaaaaa-1111-2222-3333-444444444444", format: "webp", width: 640, height: 427, bytes: 1, path: "/x" }],
  can_change: true,
});

test("the album page offers the library's photos that it does not hold, and shows library photos from their stored sizes", async () => {
  const mine = library(PHOTO);
  const other = library("bbbbbbbb-2222-3333-4444-555555555555");
  get.mockImplementation(async (path: string) =>
    path === "/admin/galleries/events" ? events : path === "/media/images" ? { items: [mine, other], total: 2 } : { ...album, photos: [{ ...photo, storage_key: null, thumb_key: null, picture: mine }] },
  );

  await showAlbum();

  expect(screen.getAllByRole("button", { name: "Add to this album" })).toHaveLength(1);
  const photos = screen.getByRole("heading", { name: "Photos" }).closest("section")!;
  expect(photos.querySelector("img")!.getAttribute("src")).toBe(`/admin/images/file/${PHOTO}/aaaaaaaa-1111-2222-3333-444444444444`);
  expect(screen.getByPlaceholderText('Left empty: "Photo from Yam Festival"')).toBeTruthy();
});

const file = (name = "a.jpg", type = "image/jpeg", size = 10) => new File([new Uint8Array(size)], name, { type });

class FakeRequest {
  static answers: { status: number; body: string }[] = [];
  static sent: { url: string; key: string | null; file: Blob }[] = [];
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  status = 0;
  responseText = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  headers: Record<string, string> = {};
  url = "";
  open(_method: string, url: string) {
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name.toLowerCase()] = value;
  }
  send(file: Blob) {
    FakeRequest.sent.push({ url: this.url, key: this.headers["idempotency-key"] ?? null, file });
    const answer = FakeRequest.answers.shift() ?? { status: 201, body: JSON.stringify({ id: PHOTO }) };
    this.status = answer.status;
    this.responseText = answer.body;
    queueMicrotask(() => this.onload?.());
  }
}

beforeEach(() => {
  FakeRequest.answers = [];
  FakeRequest.sent = [];
  vi.stubGlobal("XMLHttpRequest", FakeRequest);
});

test("the uploader lists each chosen photo and refuses wrong files without sending them", () => {
  render(<AlbumPhotoUploader albumId={ID} room={5} />);

  fireEvent.change(screen.getByLabelText(/Choose photos/), { target: { files: [file("ok.jpg"), file("bad.gif", "image/gif"), file("huge.png", "image/png", 12 * 1024 * 1024 + 1)] } });

  expect(screen.getByText("ok.jpg")).toBeTruthy();
  expect(screen.getByText(/not a JPEG, PNG or WebP/i)).toBeTruthy();
  expect(screen.getByText(/larger than 12 MB/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Upload 1 Photo" })).toBeTruthy();
  expect(FakeRequest.sent).toEqual([]);
});

test("the uploader sends each photo to the library as a gallery photo and adds it to the album, one after another", async () => {
  postFor.mockResolvedValue({ status: 201, data: { id: PHOTO, photo_count: 1 } });
  FakeRequest.answers = [
    { status: 201, body: JSON.stringify({ id: PHOTO }) },
    { status: 422, body: "{}" },
    { status: 201, body: JSON.stringify({ id: SECOND }) },
  ];
  render(<AlbumPhotoUploader albumId={ID} room={5} />);
  fireEvent.change(screen.getByLabelText(/Choose photos/), { target: { files: [file("one.jpg"), file("two.jpg"), file("three.jpg")] } });

  fireEvent.click(screen.getByRole("button", { name: "Upload 3 Photos" }));

  await waitFor(() => expect(screen.getByText("2 photos were added.")).toBeTruthy());
  expect(FakeRequest.sent.map((sent) => sent.url)).toEqual(Array(3).fill("/admin/images/upload?purpose=gallery"));
  expect(new Set(FakeRequest.sent.map((sent) => sent.key)).size).toBe(3);
  expect(postFor.mock.calls.map((call) => call[2].asset_id)).toEqual([PHOTO, SECOND]);
  // The one that failed stays, with the reason, and can be tried again.
  expect(screen.getByText("two.jpg")).toBeTruthy();
  expect(screen.getByText(/could not be used as a picture/i)).toBeTruthy();
  expect(refresh).toHaveBeenCalled();
});

test("a photo that uploaded but could not be added is added again without uploading twice", async () => {
  postFor.mockResolvedValueOnce({ status: 409, data: null }).mockResolvedValueOnce({ status: 201, data: { id: PHOTO, photo_count: 1 } });
  render(<AlbumPhotoUploader albumId={ID} room={5} />);
  fireEvent.change(screen.getByLabelText(/Choose photos/), { target: { files: [file("one.jpg")] } });

  fireEvent.click(screen.getByRole("button", { name: "Upload 1 Photo" }));
  await waitFor(() => expect(screen.getByText(/full or was changed/)).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Upload 1 Photo" }));

  await waitFor(() => expect(screen.getByText("1 photo was added.")).toBeTruthy());
  expect(FakeRequest.sent).toHaveLength(1);
  expect(postFor).toHaveBeenCalledTimes(2);
});

test("the uploader will not send more photos than there is room for", () => {
  render(<AlbumPhotoUploader albumId={ID} room={1} />);

  fireEvent.change(screen.getByLabelText(/Choose photos/), { target: { files: [file("one.jpg"), file("two.jpg")] } });

  expect(screen.getByText(/room for 1/, { selector: "p" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Upload 2 Photos" }) as HTMLButtonElement).disabled).toBe(true);
});

test("a full album says so instead of offering to add photos", () => {
  render(<AlbumPhotoUploader albumId={ID} room={0} />);

  expect(screen.getByText(/This album is full/)).toBeTruthy();
  expect(screen.queryByLabelText(/Choose photos/)).toBeNull();
});
