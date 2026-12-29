import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { MediaImage, MediaImagePage, Me } from "@/api/types";

const ID = "11111111-2222-3333-4444-555555555555";
const SMALL = "aaaaaaaa-2222-3333-4444-555555555555";
const LARGE = "bbbbbbbb-2222-3333-4444-555555555555";

let me: Me;
vi.mock("@/services/session", () => ({ getMe: async () => me, accessToken: async () => "t" }));
const get = vi.fn();
const post = vi.fn();
const postFor = vi.fn();
vi.mock("@/services/api", () => ({
  get: (...args: unknown[]) => get(...args),
  post: (...args: unknown[]) => post(...args),
  postFor: (...args: unknown[]) => postFor(...args),
  getBytes: vi.fn(),
  sendPicture: vi.fn(),
}));
const push = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

import { removeImage, saveImage } from "@/app/admin/images/actions";
import ImagePage from "@/app/admin/images/[id]/page";
import ListPage from "@/app/admin/images/page";
import { FocalPointPicker } from "@/components/media/FocalPointPicker";
import { ImageUploader } from "@/components/media/ImageUploader";
import { ResponsiveImage } from "@/components/media/ResponsiveImage";
import { needsDescription } from "@/content/admin-images";
import { isTooSmall, libraryPurposeFrom, purposeFrom, toFraction, toPercent } from "@/content/media-slots";
import { canOpen, visibleSections } from "@/lib/portal";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["SECRETARY"], permissions, mfa_required: true, mfa_verified: true });

const image: MediaImage = {
  id: ID,
  purpose: "event",
  status: "ready",
  width: 1000,
  height: 600,
  mime_type: "image/webp",
  size_bytes: 90_000,
  alt_text: "Dancers in red",
  decorative: false,
  focal_x: 0.25,
  focal_y: 0.75,
  owner_member_id: null,
  created_at: "2026-12-28T10:00:00Z",
  variants: [
    { id: LARGE, format: "webp", width: 1000, height: 600, bytes: 80_000, path: `/api/v1/media/images/${ID}/variants/${LARGE}` },
    { id: SMALL, format: "webp", width: 320, height: 192, bytes: 12_000, path: `/api/v1/media/images/${ID}/variants/${SMALL}` },
  ],
  can_change: true,
};
const page = (items: MediaImage[], total = items.length): MediaImagePage => ({ items, total });
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const showImage = async (query: Record<string, string> = {}, id = ID) => render(await ImagePage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(query) }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["content.manage"]);
  get.mockImplementation(async (path: string) => (path === "/media/images" ? page([image]) : image));
});

// --- who is offered the page ----------------------------------------------------------------------

test("images are offered to those who manage or read content, and to nobody else", () => {
  for (const permissions of [["content.manage"], ["view.all"]]) expect(canOpen(permissions, "/admin/images")).toBe(true);
  for (const permissions of [["dues.manage"], ["attendance.manage"], ["members.read"], ["messages.manage"], ["roles.manage"]]) {
    expect(visibleSections(permissions).map((s) => s.href)).not.toContain("/admin/images");
  }
});

test("someone without permission is told so and nothing is asked for", async () => {
  me = officer(["dues.manage"]);

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

// --- the list -------------------------------------------------------------------------------------

test("the list shows each picture with its use, size and what it still needs", async () => {
  get.mockResolvedValue(page([{ ...image, alt_text: null, width: 800, height: 480 }]));

  render(await ListPage({ searchParams: Promise.resolve({ purpose: "event", page: "2" }) }));

  const params = get.mock.calls[0][1] as URLSearchParams;
  expect(Object.fromEntries(params)).toMatchObject({ purpose: "event", limit: "24", offset: "24" });
  expect(screen.getByText("800 × 480 pixels")).toBeTruthy();
  expect(screen.getByText("Needs a description")).toBeTruthy();
  expect(screen.getByText("Small for its use")).toBeTruthy();
  expect(screen.getByRole("link", { name: /^Open the event picture/ }).getAttribute("href")).toBe(`/admin/images/${ID}`);
  const tile = document.querySelector("li img")!;
  expect(tile.getAttribute("srcset")).toBe(`/admin/images/file/${ID}/${SMALL} 320w, /admin/images/file/${ID}/${LARGE} 1000w`);
  expect(tile.getAttribute("loading")).toBe("lazy");
  expect(screen.getByRole("link", { name: "Event picture" }).getAttribute("aria-current")).toBe("true");
});

test("an unknown filter shows everything, and an empty list says so", async () => {
  get.mockResolvedValue(page([]));

  render(await ListPage({ searchParams: Promise.resolve({ purpose: "constructor", notice: "__proto__" }) }));

  expect(get.mock.calls[0][1].has("purpose")).toBe(false);
  expect(screen.getByText("No pictures to show.")).toBeTruthy();
  expect(screen.queryByRole("status")).toBeNull();
  // Members' own photos are not part of this page: they have no filter, and asking for them shows all.
  expect(screen.queryByRole("link", { name: "Profile picture" })).toBeNull();
  cleanup();
  render(await ListPage({ searchParams: Promise.resolve({ purpose: "avatar" }) }));
  expect(get.mock.calls[1][1].has("purpose")).toBe(false);
});

test("a reader sees the pictures but is not offered the upload", async () => {
  me = officer(["view.all"]);
  render(await ListPage({ searchParams: Promise.resolve({}) }));
  expect(screen.queryByText("Add a picture")).toBeNull();
  expect(document.querySelector("li img")).toBeTruthy();
  cleanup();

  me = officer(["content.manage"]);
  render(await ListPage({ searchParams: Promise.resolve({ notice: "deleted" }) }));
  expect(screen.getByText("Add a picture")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("The picture was deleted.");
});

test("someone not signed in is sent to sign in", async () => {
  get.mockResolvedValue(null);
  await expect(ListPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect:/login?next=%2Fadmin%2Fimages");
});

test("long lists have pages", async () => {
  get.mockResolvedValue(page([image], 50));
  render(await ListPage({ searchParams: Promise.resolve({ page: "2" }) }));
  expect(screen.getByText("Page 2 of 3")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Next" }).getAttribute("href")).toBe("/admin/images?page=3");
  expect(screen.getByRole("link", { name: "Previous" }).getAttribute("href")).toBe("/admin/images");
});

// --- one picture ----------------------------------------------------------------------------------

test("a picture's page shows its focal point, description, sizes and delete", async () => {
  await showImage({ notice: "uploaded" });

  expect(screen.getByRole("status").textContent).toContain("Click the picture");
  expect((screen.getByLabelText("From the left (%)") as HTMLInputElement).value).toBe("25");
  expect((screen.getByLabelText("From the top (%)") as HTMLInputElement).value).toBe("75");
  expect((screen.getByLabelText(/^Description/) as HTMLInputElement).value).toBe("Dancers in red");
  expect(screen.getByText("320 × 192 pixels")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save Changes" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Delete Picture" })).toBeTruthy();
  expect(screen.getByText("Events list and event page")).toBeTruthy();
  expect(screen.getByText("Home page")).toBeTruthy();
});

test("the page warns about a small photo and a missing description, never both for a good one", async () => {
  get.mockResolvedValue({ ...image, width: 900, alt_text: null });
  await showImage();
  const notes = screen.getAllByRole("note").map((note) => note.textContent);
  expect(notes[0]).toContain("900 pixels wide");
  expect(notes[0]).toContain("1280 or more");
  expect(notes[1]).toContain("needs a description");
  cleanup();

  get.mockResolvedValue({ ...image, width: 1400, height: 840, alt_text: null, decorative: true });
  await showImage();
  expect(screen.queryAllByRole("note")).toHaveLength(0);
});

test("a reader can look but not change, and others' pictures that are gone are not found", async () => {
  me = officer(["view.all"]);
  get.mockResolvedValue({ ...image, can_change: false });
  await showImage();
  expect(screen.queryByRole("button", { name: "Save Changes" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete Picture" })).toBeNull();
  expect(screen.queryByLabelText("Focal point", { exact: false })).toBeNull();
  expect((screen.getByLabelText(/^Description/) as HTMLInputElement).disabled).toBe(true);
  cleanup();

  get.mockResolvedValue(null);
  await expect(showImage()).rejects.toThrow("not-found");
  get.mockResolvedValue({ ...image, status: "pending" });
  await expect(showImage()).rejects.toThrow("not-found");
  await expect(showImage({}, "not-an-id")).rejects.toThrow("not-found");
});

// --- saving and deleting --------------------------------------------------------------------------

test("saving sends the description and the focal point as fractions", async () => {
  postFor.mockResolvedValue({ status: 200, data: image });

  await expect(saveImage(form({ id: ID, alt_text: " Drummers ", focal_x: "30", focal_y: "60" }))).rejects.toThrow(`redirect:/admin/images/${ID}?notice=saved`);

  expect(postFor).toHaveBeenCalledWith(`/media/images/${ID}`, "t", { decorative: false, alt_text: "Drummers", focal_x: 0.3, focal_y: 0.6 });
});

test("a decorative picture is saved with no description, and an empty one clears it", async () => {
  postFor.mockResolvedValue({ status: 200, data: image });

  await expect(saveImage(form({ id: ID, alt_text: "ignored", decorative: "on", focal_x: "50", focal_y: "50" }))).rejects.toThrow("notice=saved");
  expect(postFor.mock.calls[0][2]).toEqual({ decorative: true, alt_text: null, focal_x: 0.5, focal_y: 0.5 });
  await expect(saveImage(form({ id: ID, alt_text: "", focal_x: "0", focal_y: "100" }))).rejects.toThrow("notice=saved");
  expect(postFor.mock.calls[1][2]).toEqual({ decorative: false, alt_text: null, focal_x: 0, focal_y: 1 });
});

test.each([
  [{ alt_text: "a", focal_x: "101", focal_y: "5" }],
  [{ alt_text: "a", focal_x: "-1", focal_y: "5" }],
  [{ alt_text: "a", focal_x: "abc", focal_y: "5" }],
  [{ alt_text: "a", focal_x: "5", focal_y: "" }],
  [{ alt_text: "a".repeat(301), focal_x: "5", focal_y: "5" }],
  [{ alt_text: "two\nlines", focal_x: "5", focal_y: "5" }],
])("saving something that is not a plain description and a point on the picture is refused: %j", async (values) => {
  await expect(saveImage(form({ id: ID, ...values }))).rejects.toThrow("notice=refused");
  expect(postFor).not.toHaveBeenCalled();
});

test.each([
  [401, "redirect:/login?next=%2Fadmin%2Fimages%2F" + ID],
  [404, "redirect:/admin/images"],
  [422, "notice=refused"],
  [500, "notice=failed"],
])("a save answered %i is told plainly", async (status, expected) => {
  postFor.mockResolvedValue({ status, data: null });
  await expect(saveImage(form({ id: ID, alt_text: "a", focal_x: "5", focal_y: "5" }))).rejects.toThrow(expected);
});

test("a bad id is never sent anywhere", async () => {
  await expect(saveImage(form({ id: "x", alt_text: "a", focal_x: "5", focal_y: "5" }))).rejects.toThrow("redirect:/admin/images");
  await expect(removeImage(form({ id: "x" }))).rejects.toThrow("redirect:/admin/images");
  expect(postFor).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

test.each([
  [204, `redirect:/admin/images?notice=deleted`],
  [409, `notice=inUse`],
  [503, `notice=failed`],
])("deleting answered %i is told plainly", async (status, expected) => {
  post.mockResolvedValue(status);
  await expect(removeImage(form({ id: ID }))).rejects.toThrow(expected);
  expect(post).toHaveBeenCalledWith(`/media/images/${ID}/delete`, "t");
});

// --- the responsive picture -----------------------------------------------------------------------

test("a responsive picture lists its sizes, keeps its frame and crops around the focal point", () => {
  const sizes = [
    { src: "/b.webp", width: 800 },
    { src: "/a.webp", width: 320 },
  ];
  const { container } = render(<ResponsiveImage sizes={sizes} alt="Dancers" ratio={2} focal={{ x: 0.2, y: 0.9 }} displayWidths="50vw" />);

  const img = container.querySelector("img")!;
  expect(img.getAttribute("srcset")).toBe("/a.webp 320w, /b.webp 800w");
  expect(img.getAttribute("src")).toBe("/b.webp");
  expect(img.getAttribute("sizes")).toBe("50vw");
  expect(img.getAttribute("alt")).toBe("Dancers");
  expect(img.getAttribute("loading")).toBe("lazy");
  expect(img.getAttribute("fetchpriority")).toBe("auto");
  expect(img.style.objectPosition).toBe("20% 90%");
  expect((container.firstElementChild as HTMLElement).style.aspectRatio).toBe("2 / 1");
  expect(sizes[0].width).toBe(800);
});

test("only the top picture is loaded first, a decorative one has no description, and a missing one shows a placeholder", () => {
  const sizes = [{ src: "/a.webp", width: 320 }];
  const top = render(<ResponsiveImage sizes={sizes} alt="Banner" priority width={2560} height={1024} decorative />).container.querySelector("img")!;
  expect(top.getAttribute("loading")).toBe("eager");
  expect(top.getAttribute("fetchpriority")).toBe("high");
  expect(top.getAttribute("alt")).toBe("");
  cleanup();

  const { container } = render(<ResponsiveImage sizes={[]} alt="Lost" width={1000} height={500} />);
  expect(container.querySelector("img")).toBeNull();
  expect(container.firstElementChild!.getAttribute("aria-hidden")).toBe("true");
  expect((container.firstElementChild as HTMLElement).style.aspectRatio).toBe("2 / 1");
});

test("the slot rules: a small photo is flagged, a use is looked up safely, percentages stay in range", () => {
  expect(isTooSmall("hero", 1920)).toBe(true);
  expect(isTooSmall("hero", 2560)).toBe(false);
  expect(isTooSmall("avatar", null)).toBe(false);
  expect(purposeFrom("hero")).toBe("hero");
  expect(purposeFrom("constructor")).toBeNull();
  expect(purposeFrom(undefined)).toBeNull();
  expect(libraryPurposeFrom("avatar")).toBeNull();
  expect(libraryPurposeFrom("sponsor")).toBe("sponsor");
  expect(toPercent(0.254)).toBe(25);
  expect(toPercent(5)).toBe(100);
  expect(toFraction(-3)).toBe(0);
  expect(toFraction(250)).toBe(1);
  expect(needsDescription({ ...image, alt_text: "  " })).toBe(true);
  expect(needsDescription({ ...image, alt_text: null, decorative: true })).toBe(false);
});

// --- the focal point picker -----------------------------------------------------------------------

const sizes = [{ src: "/a.webp", width: 320 }];
const picker = (extra: Partial<React.ComponentProps<typeof FocalPointPicker>> = {}) =>
  render(<FocalPointPicker purpose="event" sizes={sizes} width={1000} height={500} alt="Dancers" initial={{ x: 0.5, y: 0.5 }} {...extra} />);
const left = () => screen.getByLabelText("From the left (%)") as HTMLInputElement;
const top = () => screen.getByLabelText("From the top (%)") as HTMLInputElement;

test("the arrow keys move the focal point a little, and with shift a lot, and never off the picture", () => {
  picker({ initial: { x: 0.02, y: 0.98 } });
  const marker = screen.getByRole("button", { name: /^Focal point/ });

  fireEvent.keyDown(marker, { key: "ArrowLeft" });
  fireEvent.keyDown(marker, { key: "ArrowLeft", shiftKey: true });
  fireEvent.keyDown(marker, { key: "ArrowDown", shiftKey: true });
  expect(left().value).toBe("0");
  expect(top().value).toBe("100");
  fireEvent.keyDown(marker, { key: "ArrowUp" });
  fireEvent.keyDown(marker, { key: "ArrowRight", shiftKey: true });
  expect(left().value).toBe("10");
  expect(top().value).toBe("99");
  expect(marker.getAttribute("aria-label")).toContain("10 percent from the left and 99 percent from the top");
});

test("clicking the picture places the point where it was clicked, relative to the picture", () => {
  picker();
  const area = screen.getByTestId("focal-area");
  area.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 200, right: 500, bottom: 250, x: 100, y: 50, toJSON: () => ({}) });

  fireEvent.pointerDown(area, { clientX: 200, clientY: 100, pointerId: 1, buttons: 1 });
  expect(left().value).toBe("25");
  expect(top().value).toBe("25");
  fireEvent.pointerMove(area, { clientX: 900, clientY: -40, pointerId: 1, buttons: 1 });
  expect(left().value).toBe("100");
  expect(top().value).toBe("0");
  fireEvent.pointerMove(area, { clientX: 300, clientY: 150, pointerId: 1, buttons: 0 });
  expect(left().value).toBe("100");
});

test("typed percentages move the point, and nonsense is ignored", () => {
  picker();
  fireEvent.change(left(), { target: { value: "80" } });
  fireEvent.change(top(), { target: { value: "-5" } });
  expect(left().value).toBe("80");
  expect(top().value).toBe("0");
  fireEvent.change(left(), { target: { value: "" } });
  expect(left().value).toBe("80");
  expect(left().name).toBe("focal_x");
  expect(top().name).toBe("focal_y");
});

test("each frame of the use is previewed, trimmed around the point, with no repeated description", () => {
  const { container } = picker({ initial: { x: 0.1, y: 0.2 } });

  expect(screen.getByText("Events list and event page")).toBeTruthy();
  expect(screen.getByText("Home page")).toBeTruthy();
  const previews = Array.from(container.querySelectorAll("figure img")) as HTMLImageElement[];
  expect(previews).toHaveLength(2);
  for (const preview of previews) {
    expect(preview.style.objectPosition).toBe("10% 20%");
    expect(preview.getAttribute("alt")).toBe("");
  }
  fireEvent.change(left(), { target: { value: "70" } });
  expect((container.querySelector("figure img") as HTMLImageElement).style.objectPosition).toBe("70% 20%");
});

test("a picture that may not be changed has no marker and cannot be clicked", () => {
  picker({ disabled: true });
  expect(screen.queryByRole("button", { name: /^Focal point/ })).toBeNull();
  const area = screen.getByTestId("focal-area");
  area.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
  fireEvent.pointerDown(area, { clientX: 10, clientY: 10, pointerId: 1, buttons: 1 });
  expect(left().value).toBe("50");
  expect(left().disabled).toBe(true);
});

// --- the uploader ---------------------------------------------------------------------------------

class FakeRequest {
  static all: FakeRequest[] = [];
  method = "";
  url = "";
  headers: Record<string, string> = {};
  body: unknown = null;
  status = 0;
  responseText = "";
  upload: { onprogress?: (event: unknown) => void; onload?: () => void } = {};
  onload?: () => void;
  onerror?: () => void;
  ontimeout?: () => void;
  constructor() {
    FakeRequest.all.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  finish(status: number, text = "{}") {
    this.status = status;
    this.responseText = text;
    this.onload?.();
  }
}
const picture = (name = "a.jpg", type = "image/jpeg", size = 1000) => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};
const choose = (file: File) => fireEvent.change(screen.getByLabelText(/Choose a picture/), { target: { files: [file] } });
const last = () => FakeRequest.all[FakeRequest.all.length - 1];

beforeEach(() => {
  FakeRequest.all = [];
  vi.stubGlobal("XMLHttpRequest", FakeRequest);
});
afterEach(() => vi.unstubAllGlobals());

test("the upload button waits for a picture, and refuses the wrong type or a file over 12 MB", () => {
  render(<ImageUploader purpose={null} />);
  const button = screen.getByRole("button", { name: "Upload Picture" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);

  choose(picture("a.gif", "image/gif"));
  expect(screen.getByRole("alert").textContent).toBe("That is not a JPEG, PNG or WebP picture.");
  expect(button.disabled).toBe(true);
  choose(picture("a.jpg", "image/jpeg", 12 * 1024 * 1024 + 1));
  expect(screen.getByRole("alert").textContent).toBe("That file is larger than 12 MB.");
  choose(picture());
  expect(screen.queryByRole("alert")).toBeNull();
  expect(button.disabled).toBe(false);
});

test("the picture is sent to this site with its use, description and a retry key, and the page opens when it is done", () => {
  render(<ImageUploader purpose="hero" />);
  const file = picture();
  choose(file);

  fireEvent.click(screen.getByRole("button", { name: "Upload Picture" }));

  const request = last();
  expect(request.method).toBe("POST");
  expect(request.url).toBe("/admin/images/upload?purpose=hero");
  expect(request.headers["Content-Type"]).toBe("application/octet-stream");
  expect(request.headers["Idempotency-Key"]).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  expect(request.body).toBe(file);
  act(() => request.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 }));
  expect(screen.getByText("Uploading… 50%")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Uploading…" }) as HTMLButtonElement).disabled).toBe(true);
  act(() => request.upload.onload?.());
  expect(screen.getByText("Checking and preparing the picture…")).toBeTruthy();
  act(() => request.finish(201, JSON.stringify({ id: ID })));
  expect(push).toHaveBeenCalledWith(`/admin/images/${ID}?notice=uploaded`);
});

test.each([
  [413, "larger than 12 MB"],
  [415, "not a JPEG, PNG or WebP"],
  [422, "could not be used as a picture"],
  [409, "may still be finishing"],
  [429, "Too many pictures"],
  [503, "cannot be processed right now"],
  [403, "not allowed"],
  [500, "could not be uploaded"],
])("an upload answered %i tells the person what happened and can be tried again", (status, words) => {
  render(<ImageUploader purpose={null} />);
  choose(picture());
  fireEvent.click(screen.getByRole("button", { name: "Upload Picture" }));
  const first = last().headers["Idempotency-Key"];

  act(() => last().finish(status));

  expect(screen.getByRole("alert").textContent).toContain(words);
  expect((screen.getByRole("button", { name: "Upload Picture" }) as HTMLButtonElement).disabled).toBe(false);
  // The same picture sent again uses the same retry key, so it can never be stored twice.
  fireEvent.click(screen.getByRole("button", { name: "Upload Picture" }));
  expect(last().headers["Idempotency-Key"]).toBe(first);
});

test("a different picture or use gets a new retry key", () => {
  render(<ImageUploader purpose={null} />);
  choose(picture());
  fireEvent.click(screen.getByRole("button", { name: "Upload Picture" }));
  const first = last().headers["Idempotency-Key"];
  act(() => last().finish(503));

  fireEvent.change(screen.getByLabelText(/Where will it be used/), { target: { value: "gallery" } });
  fireEvent.click(screen.getByRole("button", { name: "Upload Picture" }));
  expect(last().headers["Idempotency-Key"]).not.toBe(first);
  expect(last().url).toContain("purpose=gallery");
});

test("a lost connection or an answer without a picture is a plain failure", () => {
  render(<ImageUploader purpose={null} />);
  choose(picture());
  fireEvent.click(screen.getByRole("button", { name: "Upload Picture" }));
  act(() => last().onerror?.());
  expect(screen.getByRole("alert").textContent).toContain("could not be uploaded");

  fireEvent.click(screen.getByRole("button", { name: "Upload Picture" }));
  act(() => last().finish(201, "not json"));
  expect(screen.getByRole("alert").textContent).toContain("could not be uploaded");
  expect(push).not.toHaveBeenCalled();
});

test("the choice of use lists every use with its recommended width", () => {
  render(<ImageUploader purpose={null} />);
  const options = within(screen.getByLabelText(/Where will it be used/)).getAllByRole("option").map((option) => option.textContent);
  expect(options).toEqual(["Home page banner", "Event picture", "Gallery photo", "Board portrait", "Sponsor or advert"]);
  expect(screen.getByText(/1280 pixels wide or more/)).toBeTruthy();
});
