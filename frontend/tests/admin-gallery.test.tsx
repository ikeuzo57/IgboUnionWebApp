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
const upload = vi.fn();
vi.mock("@/services/api", () => ({
  get: (...args: unknown[]) => get(...args),
  post: (...args: unknown[]) => post(...args),
  postFor: (...args: unknown[]) => postFor(...args),
  upload: (...args: unknown[]) => upload(...args),
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
  useRouter: () => ({ refresh }),
}));

import AlbumPage from "@/app/admin/gallery/[id]/page";
import { deleteAlbum, movePhoto, publishAlbum, removePhoto, saveAlbum, unpublishAlbum, updatePhoto, uploadAlbumPhoto } from "@/app/admin/gallery/actions";
import ListPage from "@/app/admin/gallery/page";
import NewPage from "@/app/admin/gallery/new/page";
import { PhotoUploader } from "@/components/admin/PhotoUploader";
import { albumViewFrom } from "@/content/admin-gallery";
import { visibleSections } from "@/lib/portal";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["SECRETARY"], permissions, mfa_required: true, mfa_verified: true });

const photo = { id: PHOTO, storage_key: "gallery-photos/a.jpg", thumb_key: "gallery-photos/a-t.jpg", alt_text: "Dancers <b>in red</b>", caption: "Opening", width: 1600, height: 800 };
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
  expect((within(photos).getAllByLabelText("Description")[0] as HTMLInputElement).value).toBe("Dancers <b>in red</b>");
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

  expect(screen.getByText(/add at least one photo and describe every photo/)).toBeTruthy();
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

test("publishing, unpublishing and deleting send the version and say what happened", async () => {
  post.mockResolvedValue(200);

  await expect(publishAlbum(form({ id: ID, version: "v1" }))).rejects.toThrow(`redirect:/admin/gallery/${ID}?notice=published`);
  expect(post).toHaveBeenCalledWith(`/admin/galleries/${ID}/publish`, "t", { version: "v1" });
  await expect(unpublishAlbum(form({ id: ID, version: "v2" }))).rejects.toThrow("?notice=unpublished");
  await expect(deleteAlbum(form({ id: ID, version: "v3" }))).rejects.toThrow("redirect:/admin/gallery?notice=deleted");
});

test("an album that is not ready to publish, or was changed, says so", async () => {
  post.mockResolvedValueOnce(422).mockResolvedValueOnce(409).mockResolvedValueOnce(503);

  await expect(publishAlbum(form({ id: ID, version: "v" }))).rejects.toThrow("?notice=notReady");
  await expect(publishAlbum(form({ id: ID, version: "v" }))).rejects.toThrow("?notice=changed");
  await expect(publishAlbum(form({ id: ID, version: "v" }))).rejects.toThrow("?notice=failed");
  await expect(publishAlbum(form({ id: "nope", version: "v" }))).rejects.toThrow("redirect:/admin/gallery");
});

test("a photo's description and caption are saved, and a description is required", async () => {
  post.mockResolvedValue(200);

  await expect(updatePhoto(form({ id: ID, photo: PHOTO, alt_text: "Drummers", caption: "" }))).rejects.toThrow("?notice=photoSaved");
  expect(post).toHaveBeenCalledWith(`/admin/galleries/${ID}/photos/${PHOTO}`, "t", { alt_text: "Drummers", caption: null });
  post.mockClear();

  await expect(updatePhoto(form({ id: ID, photo: PHOTO, alt_text: " ", caption: "" }))).rejects.toThrow("?notice=refused");
  expect(post).not.toHaveBeenCalled();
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
  expect(await uploadAlbumPhoto(form({ id: ID, alt_text: "two\rlines", photo: file() }))).toMatchObject({ ok: false });
  expect(await uploadAlbumPhoto(form({ id: ID, alt_text: "ok", caption: "two\rlines", photo: file() }))).toMatchObject({ ok: false });
  await expect(updatePhoto(form({ id: ID, photo: PHOTO, alt_text: "ok", caption: "a\rb" }))).rejects.toThrow("?notice=refused");
  expect(upload).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

const file = (name = "a.jpg", type = "image/jpeg", size = 10) => new File([new Uint8Array(size)], name, { type });

test("one photo is uploaded with its description and caption in the address", async () => {
  upload.mockResolvedValue({ status: 201, data: { id: PHOTO, photo_count: 1 } });

  const result = await uploadAlbumPhoto(form({ id: ID, alt_text: "Dancers", caption: "Opening", photo: file() }));

  expect(result).toEqual({ ok: true });
  const [path, token] = upload.mock.calls[0];
  expect(token).toBe("t");
  const url = new URL(`https://x${path}`);
  expect(url.pathname).toBe(`/admin/galleries/${ID}/photos`);
  expect(Object.fromEntries(url.searchParams)).toEqual({ alt_text: "Dancers", caption: "Opening" });
});

test("an upload is refused before it is sent when the file or description is wrong", async () => {
  const big = file("big.jpg", "image/jpeg", 5 * 1024 * 1024 + 1);

  expect(await uploadAlbumPhoto(form({ id: ID, alt_text: "x", photo: big }))).toMatchObject({ ok: false, error: expect.stringMatching(/5 MB/) });
  expect(await uploadAlbumPhoto(form({ id: ID, alt_text: " ", photo: file() }))).toMatchObject({ ok: false, error: expect.stringMatching(/describe/) });
  expect(await uploadAlbumPhoto(form({ id: "nope", alt_text: "x", photo: file() }))).toMatchObject({ ok: false });
  expect(await uploadAlbumPhoto(form({ id: ID, alt_text: "x" }))).toMatchObject({ ok: false });
  expect(upload).not.toHaveBeenCalled();
});

test.each([
  [422, /could not be used/],
  [409, /full or was changed/],
  [503, /cannot be stored/],
  [401, /signed out/],
  [500, /could not be uploaded/],
])("an upload the API answers %i with is explained", async (status, message) => {
  upload.mockResolvedValue({ status, data: null });

  const result = await uploadAlbumPhoto(form({ id: ID, alt_text: "x", photo: file() }));

  expect(result).toMatchObject({ ok: false, error: expect.stringMatching(message) });
});

test("the uploader lists each chosen photo with a description to fill in, and refuses wrong files", () => {
  render(<PhotoUploader albumId={ID} albumTitle="Yam Festival" room={5} />);

  fireEvent.change(screen.getByLabelText(/Choose photos/), { target: { files: [file("ok.jpg"), file("bad.gif", "image/gif"), file("huge.png", "image/png", 5 * 1024 * 1024 + 1)] } });

  expect(screen.getByText("ok.jpg")).toBeTruthy();
  expect((screen.getAllByLabelText(/^Description/)[0] as HTMLInputElement).value).toBe("Yam Festival");
  expect(screen.getByText(/not a JPEG, PNG or WebP/i)).toBeTruthy();
  expect(screen.getByText(/larger than 5 MB/)).toBeTruthy();
  // Only the usable photo is sent.
  expect(screen.getByRole("button", { name: "Upload 1 Photo" })).toBeTruthy();
});

test("the uploader sends the photos one at a time, keeps the ones that failed, and refreshes", async () => {
  const sent: string[] = [];
  upload.mockImplementation(async (path: string) => {
    sent.push(new URL(`https://x${path}`).searchParams.get("alt_text")!);
    return sent.length === 2 ? { status: 422, data: null } : { status: 201, data: { id: PHOTO, photo_count: sent.length } };
  });
  render(<PhotoUploader albumId={ID} albumTitle="Yam" room={5} />);
  fireEvent.change(screen.getByLabelText(/Choose photos/), { target: { files: [file("one.jpg"), file("two.jpg")] } });
  fireEvent.change(screen.getAllByLabelText(/^Description/)[0], { target: { value: "First" } });
  fireEvent.change(screen.getAllByLabelText(/^Description/)[1], { target: { value: "Second" } });

  fireEvent.click(screen.getByRole("button", { name: "Upload 2 Photos" }));

  await waitFor(() => expect(screen.getByText("1 photo was added.")).toBeTruthy());
  expect(sent).toEqual(["First", "Second"]);
  expect(screen.queryByText("one.jpg")).toBeNull();
  expect(screen.getByText("two.jpg")).toBeTruthy();
  expect(screen.getByText(/could not be used as a picture/)).toBeTruthy();
  expect(refresh).toHaveBeenCalled();
});

test("the uploader will not send more photos than there is room for", () => {
  render(<PhotoUploader albumId={ID} albumTitle="Yam" room={1} />);

  fireEvent.change(screen.getByLabelText(/Choose photos/), { target: { files: [file("one.jpg"), file("two.jpg")] } });

  expect(screen.getByText(/room for 1/, { selector: "p" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Upload 2 Photos" }) as HTMLButtonElement).disabled).toBe(true);
});

test("a full album says so instead of offering to add photos", () => {
  render(<PhotoUploader albumId={ID} albumTitle="Yam" room={0} />);

  expect(screen.getByText(/This album is full/)).toBeTruthy();
  expect(screen.queryByLabelText(/Choose photos/)).toBeNull();
});
