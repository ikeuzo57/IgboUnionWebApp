import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AdminSponsorDetail, Me, Sponsor } from "@/api/types";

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

import DetailPage from "@/app/admin/sponsors/[id]/page";
import { chooseLogo, hideSponsor, publishSponsor, removeLogo, saveSponsor } from "@/app/admin/sponsors/actions";
import ListPage from "@/app/admin/sponsors/page";
import { SponsorCarousel } from "@/components/home/SponsorCarousel";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["SECRETARY"], permissions, mfa_required: true, mfa_verified: true });

const sponsor: AdminSponsorDetail = {
  id: ID,
  name: "Ada Foods",
  tagline: "Good food",
  website_url: "https://ada.example",
  logo_path: null,
  picture: null,
  is_published: false,
  sort_order: 100,
  starts_on: null,
  ends_on: null,
  showing: false,
  version: "2098-01-01T00:00:00.123456Z",
  can_manage: true,
};
const typed = { name: "Ada Foods", tagline: "", website_url: "", sort_order: "100", starts_on: "", ends_on: "" };
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["content.manage"]);
});

const featured: Sponsor[] = [
  { name: "Ada Foods", tagline: "Good food", website_url: "https://ada.example", logo_path: null, logo: null },
  { name: "Obi Print", tagline: null, website_url: null, logo_path: null, logo: null },
  { name: "Evil", tagline: null, website_url: "javascript:alert(1)", logo_path: null, logo: null },
];

test("featured businesses show their name, tagline and a safe link", () => {
  render(<SponsorCarousel sponsors={featured} />);

  const link = screen.getByRole("link", { name: /Ada Foods/ });
  expect(link.getAttribute("href")).toBe("https://ada.example");
  expect(link.getAttribute("rel")).toBe("noopener noreferrer sponsored");
  expect(screen.getByText("Good food")).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Obi Print/ })).toBeNull();
  expect(screen.getByText("Obi Print")).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Evil/ })).toBeNull();
});

test.each([[[]], [null]])("with %j the whole section is left out", (sponsors) => {
  const { container } = render(<SponsorCarousel sponsors={sponsors} />);

  expect(container.innerHTML).toBe("");
});

test("someone without the permission is told so and nothing is asked for", async () => {
  me = officer(["members.read"]);

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("the list says what visitors see for each sponsor", async () => {
  get.mockResolvedValue({
    items: [
      { ...sponsor, id: "a", name: "One", is_published: true, showing: true },
      { ...sponsor, id: "b", name: "Two", is_published: true, showing: false, starts_on: "2099-01-05" },
      { ...sponsor, id: "c", name: "Three" },
    ],
  });

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(["Showing", "Outside its dates", "Hidden"].map((label) => screen.getByText(label).textContent)).toEqual(["Showing", "Outside its dates", "Hidden"]);
  expect(screen.getByText(/Jan 5, 2099 to no end/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Add Sponsor" })).toBeTruthy();
});

test("a reader sees no form and no buttons", async () => {
  me = officer(["view.all"]);
  get.mockResolvedValue({ ...sponsor, can_manage: false });

  render(await DetailPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({}) }));

  expect(screen.queryAllByRole("button").map((button) => button.textContent?.trim())).toEqual(["Logout"]);
});

test("a hidden sponsor offers Publish, a published one offers Hide", async () => {
  get.mockResolvedValue(sponsor);
  render(await DetailPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("button", { name: "Publish Sponsor" })).toBeTruthy();
  cleanup();

  get.mockResolvedValue({ ...sponsor, is_published: true, showing: true });
  render(await DetailPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("button", { name: "Hide Sponsor" })).toBeTruthy();
});

test("a new sponsor is sent with empty optional fields as nothing", async () => {
  postFor.mockResolvedValue({ status: 201, data: { id: ID } });

  await expect(saveSponsor({}, form(typed))).rejects.toThrow(`redirect:/admin/sponsors/${ID}?notice=created`);

  expect(postFor).toHaveBeenCalledWith("/admin/sponsors", "t", {
    name: "Ada Foods",
    tagline: null,
    website_url: null,
    sort_order: 100,
    starts_on: null,
    ends_on: null,
  });
});

test.each([
  [{ ...typed, name: " " }, /Give the business a name/],
  [{ ...typed, website_url: "http://ada.example" }, /https/],
  [{ ...typed, sort_order: "0" }, /position/],
  [{ ...typed, sort_order: "2.5" }, /position/],
  [{ ...typed, starts_on: "2027-02-02", ends_on: "2027-02-01" }, /last day/],
])("a bad form says why, keeps what was typed and sends nothing", async (values, message) => {
  const state = await saveSponsor({}, form(values));

  expect(state.error).toMatch(message);
  expect(state.values?.name).toBe(values.name.trim());
  expect(postFor).not.toHaveBeenCalled();
});

test.each([
  [409, /Someone else changed/],
  [422, /could not be saved/],
  [403, /Please try again/],
])("a save answered with %i keeps what was typed", async (status, message) => {
  postFor.mockResolvedValue({ status, data: null });

  const state = await saveSponsor({}, form({ ...typed, id: ID, version: sponsor.version }));

  expect(state.error).toMatch(message);
  expect(postFor.mock.calls[0][0]).toBe(`/admin/sponsors/${ID}`);
  expect(postFor.mock.calls[0][2].version).toBe(sponsor.version);
});

test("publishing and hiding send the version on screen, and a conflict says so", async () => {
  post.mockResolvedValue(200);
  await expect(publishSponsor(form({ id: ID, version: "v1" }))).rejects.toThrow("?notice=published");
  expect(post).toHaveBeenCalledWith(`/admin/sponsors/${ID}/publish`, "t", { version: "v1" });

  post.mockResolvedValue(409);
  await expect(hideSponsor(form({ id: ID, version: "v1" }))).rejects.toThrow("?notice=changed");
});

test("an id that is not an id never reaches the API", async () => {
  await expect(publishSponsor(form({ id: "../me" }))).rejects.toThrow("redirect:/admin/sponsors");
  await expect(saveSponsor({}, form({ ...typed, id: "../me" }))).rejects.toThrow("redirect:/admin/sponsors");
  expect(post).not.toHaveBeenCalled();
  expect(postFor).not.toHaveBeenCalled();
});

test("a logo is shown instead of the letter, and the others keep the letter", () => {
  render(<SponsorCarousel sponsors={[{ ...featured[0], logoUrl: "https://media.example/a.png" }, featured[1]]} />);

  expect(screen.getByRole("img", { name: "Ada Foods logo" }).getAttribute("src")).toBe("https://media.example/a.png");
  expect(screen.getAllByRole("img")).toHaveLength(1);
  expect(screen.getByText("O")).toBeTruthy();
});

const LOGO_ID = "99999999-8888-7777-6666-555555555555";
const logo = (overrides = {}) => ({ alt_text: null, decorative: false, width: 960, height: 320, focal_x: 0.5, focal_y: 0.5, sizes: [{ path: "media-public/a.webp", width: 640, height: 213 }], ...overrides });

test("a library logo is shown whole with every size offered, and described by the name when it has no description", () => {
  render(<SponsorCarousel sponsors={[{ ...featured[0], logo: logo(), logoSizes: [{ src: "https://media.example/media-public/a.webp", width: 640 }, { src: "https://media.example/media-public/b.webp", width: 320 }] }]} />);

  const image = screen.getByRole("img", { name: "Ada Foods logo" });
  expect(image.getAttribute("srcset")).toBe("https://media.example/media-public/b.webp 320w, https://media.example/media-public/a.webp 640w");
  expect(image.className).toContain("object-contain");
});

test("a library logo with a description uses it, and a decorative one is silent", () => {
  const sizes = [{ src: "https://media.example/media-public/a.webp", width: 640 }];
  const { rerender } = render(<SponsorCarousel sponsors={[{ ...featured[0], logo: logo({ alt_text: "Ada Foods sign" }), logoSizes: sizes }]} />);
  expect(screen.getByRole("img", { name: "Ada Foods sign" })).toBeTruthy();

  rerender(<SponsorCarousel sponsors={[{ ...featured[0], logo: logo({ decorative: true }), logoSizes: sizes }]} />);
  expect(screen.queryByRole("img")).toBeNull();
});

test("a library logo with no usable address falls back to the older logo, then the letter", () => {
  const { rerender } = render(<SponsorCarousel sponsors={[{ ...featured[0], logo: logo(), logoSizes: [], logoUrl: "https://media.example/old.png" }]} />);
  expect(screen.getByRole("img").getAttribute("src")).toBe("https://media.example/old.png");

  rerender(<SponsorCarousel sponsors={[{ ...featured[0], logo: logo(), logoSizes: [] }]} />);
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText("A")).toBeTruthy();
});

test("choosing a library logo asks for it with the version on screen, then says so", async () => {
  postFor.mockResolvedValue({ status: 200, data: { id: ID, version: "v3" } });

  await expect(chooseLogo(form({ id: ID, version: "v2", asset: LOGO_ID }))).rejects.toThrow(`redirect:/admin/sponsors/${ID}?notice=logoSet`);

  expect(postFor).toHaveBeenCalledWith(`/admin/sponsors/${ID}/logo`, "t", { version: "v2", asset_id: LOGO_ID });
});

test.each([
  [409, "changed"],
  [404, "logoGone"],
  [503, "noStorage"],
  [500, "failed"],
])("a logo answered with %i says %s", async (status, notice) => {
  postFor.mockResolvedValue({ status, data: null });

  await expect(chooseLogo(form({ id: ID, version: "v2", asset: LOGO_ID }))).rejects.toThrow(`?notice=${notice}`);
});

test("a logo that is not an id never reaches the API", async () => {
  await expect(chooseLogo(form({ id: ID, version: "v2", asset: "../me" }))).rejects.toThrow("?notice=logoGone");
  await expect(chooseLogo(form({ id: "../me", version: "v2", asset: LOGO_ID }))).rejects.toThrow("redirect:/admin/sponsors");
  expect(postFor).not.toHaveBeenCalled();
});

test("removing the logo sends the version on screen", async () => {
  post.mockResolvedValue(200);

  await expect(removeLogo(form({ id: ID, version: "v2" }))).rejects.toThrow("?notice=logoRemoved");

  expect(post).toHaveBeenCalledWith(`/admin/sponsors/${ID}/logo/delete`, "t", { version: "v2" });
});

test("publishing with storage down says so", async () => {
  post.mockResolvedValue(503);

  await expect(publishSponsor(form({ id: ID, version: "v1" }))).rejects.toThrow("?notice=noStorage");
});

const image = (overrides = {}) => ({
  id: LOGO_ID,
  purpose: "sponsor" as const,
  status: "ready" as const,
  width: 960,
  height: 320,
  mime_type: "image/webp",
  size_bytes: 1000,
  alt_text: null,
  decorative: false,
  focal_x: 0.5,
  focal_y: 0.5,
  owner_member_id: null,
  created_at: "2098-01-01T00:00:00Z",
  variants: [{ id: "aaaaaaaa-1111-2222-3333-444444444444", format: "webp", width: 640, height: 213, bytes: 500, path: "/x" }],
  can_change: true,
  ...overrides,
});
const showWith = async (detail: object, library: unknown[] = []) => {
  get.mockImplementation(async (path: string) => (path === "/media/images" ? { items: library, total: library.length } : { ...sponsor, ...detail }));
  render(await DetailPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({}) }));
};

test("the sponsor page shows the chosen logo whole, with the library to choose from", async () => {
  await showWith({ picture: image() }, [image(), image({ id: "bbbbbbbb-1111-2222-3333-444444444444" })]);

  expect(screen.getAllByRole("img")[0].getAttribute("src")).toBe(`/admin/images/file/${LOGO_ID}/aaaaaaaa-1111-2222-3333-444444444444`);
  expect(screen.getByText(/never cropped/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Remove logo" })).toBeTruthy();
  // The logo in use is not offered again; the other one is.
  expect(screen.getAllByRole("button", { name: "Use this logo" })).toHaveLength(1);
});

test("a small logo is flagged", async () => {
  await showWith({ picture: image({ width: 300 }) });

  expect(screen.getByRole("status").textContent).toMatch(/small/);
});

test("an older logo is shown with a note, and can be replaced", async () => {
  process.env.MEDIA_BASE_URL = "https://media.example";
  await showWith({ logo_path: "sponsor-logos/old.png" });

  expect(screen.getAllByRole("img")[0].getAttribute("src")).toBe("https://media.example/sponsor-logos/old.png");
  expect(screen.getByText(/added the old way/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Remove logo" })).toBeTruthy();
});

test("someone who may only look sees the logo and no way to change it", async () => {
  me = officer(["view.all"]);
  await showWith({ picture: image(), can_manage: false });

  expect(screen.getAllByRole("img").length).toBeGreaterThan(0);
  expect(screen.queryAllByRole("button").map((button) => button.textContent?.trim())).toEqual(["Logout"]);
});
