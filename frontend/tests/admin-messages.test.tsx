import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { MessageDetail, MessagePage, Me } from "@/api/types";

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
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

import DetailPage from "@/app/admin/messages/[id]/page";
import { setMessageStatus } from "@/app/admin/messages/actions";
import ListPage from "@/app/admin/messages/page";
import { messageViewFrom } from "@/content/admin-messages";
import { visibleSections } from "@/lib/portal";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["SECRETARY"], permissions, mfa_required: true, mfa_verified: true });

const message: MessageDetail = {
  id: ID,
  name: "Ada Obi",
  email: "ada@example.org",
  subject: "Dues question",
  status: "read",
  created_at: "2098-01-01T12:00:00Z",
  message: "When are dues <b>due</b>?\nThanks.",
};
const page: MessagePage = { items: [{ ...message, status: "new" }], total: 1, limit: 20, offset: 0 };

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["messages.manage"]);
  get.mockImplementation(async (path: string) => (path === "/admin/messages/counts" ? { new: 3 } : page));
});

test("only those who manage messages are offered the inbox", () => {
  expect(visibleSections(["messages.manage"]).map((s) => s.href)).toEqual(["/admin/dashboard", "/admin/messages"]);
  for (const permissions of [["view.all"], ["content.manage"], ["members.read"]]) {
    expect(visibleSections(permissions).map((s) => s.href)).not.toContain("/admin/messages");
  }
});

test.each([[undefined, "new"], ["read", "read"], ["archived", "archived"], ["all", "all"], ["x", "new"]])("view %s is %s", (value, view) => {
  expect(messageViewFrom(value)).toBe(view);
});

test("the list shows sender, subject and status, with the new count in the menu", async () => {
  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByText("Ada Obi")).toBeTruthy();
  expect(screen.getByText("Dues question")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open the message from Ada Obi" }).getAttribute("href")).toBe(`/admin/messages/${ID}`);
  expect(screen.getByRole("link", { name: /Contact Messages/ }).textContent).toContain("3");
  // The list is a plain read: nothing is posted.
  expect(post).not.toHaveBeenCalled();
  expect(postFor).not.toHaveBeenCalled();
});

test("an empty list says so", async () => {
  get.mockImplementation(async () => ({ ...page, items: [], total: 0 }));

  render(await ListPage({ searchParams: Promise.resolve({ view: "archived" }) }));

  expect(screen.getByText("No messages to show.")).toBeTruthy();
});

test("someone without the permission is told so and nothing is asked for", async () => {
  me = officer(["content.manage", "view.all"]);

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("opening a message posts to open it and shows the text as plain text", async () => {
  postFor.mockResolvedValue({ status: 200, data: message });

  const { container } = render(await DetailPage({ params: Promise.resolve({ id: ID }) }));

  expect(postFor).toHaveBeenCalledWith(`/admin/messages/${ID}/open`, "t", {});
  expect(screen.getByText(/When are dues/).textContent).toBe("When are dues <b>due</b>?\nThanks.");
  expect(container.querySelector("b")).toBeNull();
  const reply = screen.getByRole("link", { name: "Reply by email" });
  expect(reply.getAttribute("href")).toBe("mailto:ada@example.org?subject=Re%3A%20Dues%20question");
});

test("a read message offers Archive and Mark as new; an archived one only Mark as new", async () => {
  postFor.mockResolvedValue({ status: 200, data: message });
  render(await DetailPage({ params: Promise.resolve({ id: ID }) }));
  expect(screen.getByRole("button", { name: "Archive" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Mark as new" })).toBeTruthy();
  cleanup();

  postFor.mockResolvedValue({ status: 200, data: { ...message, status: "archived" } });
  render(await DetailPage({ params: Promise.resolve({ id: ID }) }));
  expect(screen.queryByRole("button", { name: "Archive" })).toBeNull();
  expect(screen.getByRole("button", { name: "Mark as new" })).toBeTruthy();
});

test("an address that is not a plain email gets no reply link", async () => {
  postFor.mockResolvedValue({ status: 200, data: { ...message, email: "a b@x?cc=evil@y" } });

  render(await DetailPage({ params: Promise.resolve({ id: ID }) }));

  expect(screen.queryByRole("link", { name: "Reply by email" })).toBeNull();
});

test.each(["x,y@example.org", "x;y@example.org"])("%s gets no reply link", async (email) => {
  postFor.mockResolvedValue({ status: 200, data: { ...message, email } });

  render(await DetailPage({ params: Promise.resolve({ id: ID }) }));

  expect(screen.queryByRole("link", { name: "Reply by email" })).toBeNull();
});

test.each([
  [404, "not-found"],
  [401, "redirect:/login"],
])("opening answered %i leads to %s", async (status, outcome) => {
  postFor.mockResolvedValue({ status, data: null });

  await expect(DetailPage({ params: Promise.resolve({ id: ID }) })).rejects.toThrow(outcome);
});

test("a malformed id is not found and nothing is asked for", async () => {
  await expect(DetailPage({ params: Promise.resolve({ id: "../me" }) })).rejects.toThrow("not-found");
  expect(postFor).not.toHaveBeenCalled();
});

test("archiving sends the status on screen and returns to the list", async () => {
  post.mockResolvedValue(200);

  await expect(setMessageStatus(form({ id: ID, seen_status: "read", status: "archived" }))).rejects.toThrow("redirect:/admin/messages?view=read&notice=archived");

  expect(post).toHaveBeenCalledWith(`/admin/messages/${ID}/status`, "t", { seen_status: "read", status: "archived" });
});

test("marking as new returns to the new messages", async () => {
  post.mockResolvedValue(200);

  await expect(setMessageStatus(form({ id: ID, seen_status: "archived", status: "new" }))).rejects.toThrow("redirect:/admin/messages?view=new&notice=new");
});

test.each([
  [409, "changed"],
  [503, "failed"],
])("a change answered %i says so", async (code, notice) => {
  post.mockResolvedValue(code);

  await expect(setMessageStatus(form({ id: ID, seen_status: "read", status: "archived" }))).rejects.toThrow(`notice=${notice}`);
});

test.each([
  { id: "../me", seen_status: "read", status: "archived" },
  { id: ID, seen_status: "bogus", status: "archived" },
  { id: ID, seen_status: "read", status: "deleted" },
])("a bad change %j sends nothing", async (values) => {
  await expect(setMessageStatus(form(values))).rejects.toThrow("redirect:/admin/messages");
  expect(post).not.toHaveBeenCalled();
});
