import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AdminSponsorDetail, Me, Sponsor } from "@/api/types";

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

import DetailPage from "@/app/admin/sponsors/[id]/page";
import { hideSponsor, publishSponsor, saveSponsor } from "@/app/admin/sponsors/actions";
import ListPage from "@/app/admin/sponsors/page";
import { SponsorForm } from "@/components/admin/SponsorForm";
import { SponsorCarousel } from "@/components/home/SponsorCarousel";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["SECRETARY"], permissions, mfa_required: true, mfa_verified: true });

const sponsor: AdminSponsorDetail = {
  id: ID,
  name: "Ada Foods",
  tagline: "Good food",
  website_url: "https://ada.example",
  logo_path: null,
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
  { name: "Ada Foods", tagline: "Good food", website_url: "https://ada.example", logo_path: null },
  { name: "Obi Print", tagline: null, website_url: null, logo_path: null },
  { name: "Evil", tagline: null, website_url: "javascript:alert(1)", logo_path: null },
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

  expect(screen.queryByRole("button")).toBeNull();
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

const saved = { status: 200, data: { id: ID, version: "v2" } };
const withLogo = (values: Record<string, string>, bytes = 10) => {
  const data = form(values);
  data.set("logo", new File([new Uint8Array(bytes)], "logo.png", { type: "image/png" }));
  return data;
};

test("a logo is shown instead of the letter, and the others keep the letter", () => {
  render(<SponsorCarousel sponsors={[{ ...featured[0], logoUrl: "https://media.example/a.png" }, featured[1]]} />);

  expect(screen.getByRole("img", { name: "Ada Foods logo" }).getAttribute("src")).toBe("https://media.example/a.png");
  expect(screen.getAllByRole("img")).toHaveLength(1);
  expect(screen.getByText("O")).toBeTruthy();
});

test("a chosen logo follows the text, with the version that save produced", async () => {
  postFor.mockResolvedValue({ ...saved, status: 201 });
  upload.mockResolvedValue(saved);

  await expect(saveSponsor({}, withLogo(typed))).rejects.toThrow("?notice=created");

  expect(upload.mock.calls[0][0]).toBe(`/admin/sponsors/${ID}/logo?version=v2`);
});

test("no logo chosen sends no upload", async () => {
  postFor.mockResolvedValue({ ...saved, status: 201 });

  await expect(saveSponsor({}, form(typed))).rejects.toThrow("?notice=created");

  expect(upload).not.toHaveBeenCalled();
});

test.each([
  [422, "badLogo"],
  [503, "noLogo"],
])("a logo refused with %i leaves the sponsor saved and says so", async (status, notice) => {
  postFor.mockResolvedValue(saved);
  upload.mockResolvedValue({ status, data: null });

  await expect(saveSponsor({}, withLogo({ ...typed, id: ID, version: "v1" }))).rejects.toThrow(`?notice=${notice}`);
});

test("removing the logo is its own change after the save", async () => {
  postFor.mockResolvedValue(saved);
  post.mockResolvedValue(200);

  await expect(saveSponsor({}, form({ ...typed, id: ID, version: "v1", remove_logo: "on" }))).rejects.toThrow("?notice=saved");

  expect(post).toHaveBeenCalledWith(`/admin/sponsors/${ID}/logo/delete`, "t", { version: "v2" });
});

test("an oversized logo saves nothing and asks for it again", async () => {
  const state = await saveSponsor({}, withLogo(typed, 5 * 1024 * 1024 + 1));

  expect(state.error).toMatch(/5 MB or smaller.*Choose the logo again/);
  expect(postFor).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
});

const stored = { id: ID, version: "v1", ...typed };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const removal = (container: HTMLElement) => container.querySelector('input[name="remove_logo"]');

test("a chosen logo is previewed, can be cleared and an oversized one is dropped", () => {
  URL.createObjectURL = vi.fn(() => "blob:chosen");
  URL.revokeObjectURL = vi.fn();
  render(<SponsorForm />);
  const field = screen.getByLabelText("Choose a logo (optional)") as HTMLInputElement;
  const pick = (bytes: number) => fireEvent.change(field, { target: { files: [new File([new Uint8Array(bytes)], "a.png", { type: "image/png" })] } });

  expect(screen.queryByRole("img")).toBeNull();
  pick(10);
  expect(screen.getByRole("img").getAttribute("src")).toBe("blob:chosen");
  click("Clear chosen logo");
  expect(screen.queryByRole("img")).toBeNull();

  pick(5 * 1024 * 1024 + 1);
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByRole("alert").textContent).toMatch(/5 MB/);
});

test("a saved logo can be marked for deletion and kept again before saving", () => {
  const { container } = render(<SponsorForm sponsor={{ ...stored, hasLogo: true, logoUrl: "https://media.example/a.png" }} />);
  expect(removal(container)).toBeNull();

  click("Delete logo");
  expect(removal(container)).toBeTruthy();
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByRole("status").textContent).toMatch(/when you save/);

  click("Keep the logo");
  expect(removal(container)).toBeNull();
  expect(screen.getByRole("img").getAttribute("src")).toBe("https://media.example/a.png");
});
