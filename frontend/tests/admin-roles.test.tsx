import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { Me, RoleChange, RoleChangePage, RoleList, RolePeoplePage } from "@/api/types";

const ID = "11111111-2222-3333-4444-555555555555";
const TECH = "aaaaaaaa-2222-3333-4444-555555555555";
const PRESIDENT = "bbbbbbbb-2222-3333-4444-555555555555";
const OLD = "cccccccc-2222-3333-4444-555555555555";
const NEW = "dddddddd-2222-3333-4444-555555555555";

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

import HistoryPage from "@/app/admin/roles/history/page";
import NewPage from "@/app/admin/roles/new/page";
import RolesPage from "@/app/admin/roles/page";
import { decideAction, requestChangeAction } from "@/app/admin/roles/actions";
import { roleLabel, searchFrom } from "@/content/admin-roles";
import { visibleSections } from "@/lib/portal";
import { decideChange } from "@/services/admin-roles";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["SUPER_ADMIN"], permissions, mfa_required: true, mfa_verified: true });
const person = (user_id: string, name: string | null, member_no: string | null = null) => ({ user_id, name, member_no });

const change = (over: Partial<RoleChange> = {}): RoleChange => ({
  id: ID,
  kind: "grant",
  role: "SECRETARY",
  status: "pending",
  target: person(NEW, "Chidi Eze", "IU-2026-0002"),
  from_person: null,
  requested_by: person(TECH, "Tech Person", "IU-2026-0001"),
  decided_by: null,
  reason: "New term <b>starts</b>",
  decision_note: null,
  requested_at: "2026-12-27T00:00:00Z",
  expires_at: "2027-01-03T00:00:00Z",
  decided_at: null,
  can_decide: false,
  can_cancel: false,
  ...over,
});
const pending: RoleChangePage = { items: [change({ can_decide: true })], total: 1, limit: 20, offset: 0 };
const roles: RoleList = {
  items: [
    { name: "SUPER_ADMIN", description: "Runs the platform", permissions: ["roles.manage", "roles.confirm"], managed: true, holders: [person(TECH, "Tech Person", "IU-2026-0001")] },
    { name: "TREASURER", description: "Keeps the dues", permissions: ["dues.manage"], managed: true, holders: [person(OLD, "Old Treasurer", "IU-2026-0003"), person("eeeeeeee-2222-3333-4444-555555555555", null)] },
    { name: "SECRETARY", description: "Takes the register", permissions: [], managed: true, holders: [] },
    { name: "ADMIN", description: "Reserved", permissions: [], managed: false, holders: [] },
    { name: "MEMBER", description: "A member", permissions: [], managed: false, holders: [] },
  ],
};
const people: RolePeoplePage = {
  items: [
    { user_id: NEW, name: "Chidi Eze", member_no: "IU-2026-0002", email: "chidi@example.org", roles: ["MEMBER"] },
    { user_id: OLD, name: "Old Treasurer", member_no: "IU-2026-0003", email: "old@example.org", roles: ["TREASURER"] },
  ],
  total: 2,
  limit: 50,
  offset: 0,
};

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const showRoles = async (query: Record<string, string> = {}) => render(await RolesPage({ searchParams: Promise.resolve(query) }));
const newPage = async (query: Record<string, string> = {}) => render(await NewPage({ searchParams: Promise.resolve(query) }));
const failure = async (call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (error) {
    return (error as Error).message;
  }
  return "";
};

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["roles.manage", "roles.confirm"]);
  get.mockImplementation(async (path: string, params?: URLSearchParams) => {
    if (path === "/admin/roles") return roles;
    if (path === "/admin/roles/people") return people;
    return params?.get("history") ? { items: [change({ status: "confirmed", decided_by: person(PRESIDENT, "Pat President"), decision_note: "ok" })], total: 1, limit: 20, offset: 0 } : pending;
  });
});

test("user roles are offered to those who ask or confirm, and to nobody else", () => {
  for (const permissions of [["roles.manage"], ["roles.confirm"]]) expect(visibleSections(permissions).map((s) => s.href)).toContain("/admin/roles");
  for (const permissions of [["view.all"], ["audit.read"], ["members.read"], ["content.manage"], ["dues.manage"]]) {
    expect(visibleSections(permissions).map((s) => s.href)).not.toContain("/admin/roles");
  }
});

test("office names read the way people say them", () => {
  expect(roleLabel("TREASURER")).toBe("Treasurer");
  expect(roleLabel("SOMETHING_NEW")).toBe("SOMETHING_NEW");
  expect(searchFrom("  ada  ")).toBe("ada");
  expect(searchFrom("x".repeat(300))).toHaveLength(100);
});

test("someone without permission is told so and nothing is asked for", async () => {
  me = officer(["audit.read"]);

  await showRoles();
  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("the page lists what is waiting and who holds each office, never the offices not managed here", async () => {
  await showRoles();

  const waiting = screen.getByRole("heading", { name: /Waiting for confirmation \(1\)/ }).closest("section")!;
  expect(within(waiting).getByText("Give an office")).toBeTruthy();
  expect(within(waiting).getByText("Secretary: Chidi Eze")).toBeTruthy();
  // What was typed as a reason is shown as text, never as markup.
  expect(within(waiting).getByText(/New term <b>starts<\/b>/)).toBeTruthy();
  expect(within(waiting).getByRole("button", { name: /Confirm Secretary: Chidi Eze/ })).toBeTruthy();
  expect(within(waiting).getByRole("button", { name: /Reject Secretary: Chidi Eze/ })).toBeTruthy();
  const offices = screen.getByRole("heading", { name: "Offices and who holds them" }).closest("section")!;
  expect(within(offices).getByText("Treasurer")).toBeTruthy();
  expect(within(offices).getByText(/Old Treasurer, Account eeeeeeee/)).toBeTruthy();
  expect(within(offices).getByText("Nobody")).toBeTruthy();
  expect(within(offices).queryByText("Admin (not used)")).toBeNull();
  expect(screen.getByRole("link", { name: "Ask for a Change" }).getAttribute("href")).toBe("/admin/roles/new");
  expect(screen.getByRole("link", { name: "History of changes" }).getAttribute("href")).toBe("/admin/roles/history");
});

test("a confirmer who cannot ask is offered the buttons but not the request link", async () => {
  me = officer(["roles.confirm"]);

  await showRoles();

  expect(screen.queryByRole("link", { name: "Ask for a Change" })).toBeNull();
  expect(screen.getByRole("button", { name: /Confirm/ })).toBeTruthy();
});

test("the one who asked can take it back and cannot confirm it", async () => {
  get.mockImplementation(async (path: string) => (path === "/admin/roles" ? roles : { items: [change({ can_cancel: true })], total: 1, limit: 20, offset: 0 }));

  await showRoles();

  expect(screen.getByRole("button", { name: /Take back/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Reject/ })).toBeNull();
});

test("a hand over shows who gives the office up and who receives it", async () => {
  get.mockImplementation(async (path: string) =>
    path === "/admin/roles" ? roles : { items: [change({ kind: "handover", role: "TREASURER", from_person: person(OLD, "Old Treasurer") })], total: 1, limit: 20, offset: 0 },
  );

  await showRoles();

  expect(screen.getByText("Hand an office over")).toBeTruthy();
  expect(screen.getByText("Treasurer: Old Treasurer → Chidi Eze")).toBeTruthy();
});

test("nothing waiting says so, and an unknown notice is ignored", async () => {
  get.mockImplementation(async (path: string) => (path === "/admin/roles" ? roles : { items: [], total: 0, limit: 20, offset: 0 }));

  await showRoles({ notice: "constructor" });

  expect(screen.getByText("Nothing is waiting.")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

test("a notice from the address is shown", async () => {
  await showRoles({ notice: "requested" });
  expect(screen.getByRole("status").textContent).toMatch(/Nothing changes until someone else confirms it/);
  cleanup();

  await showRoles({ notice: "own" });
  expect(screen.getByRole("alert").textContent).toMatch(/involves you/);
});

test("a missing session sends the officer to sign in", async () => {
  get.mockResolvedValue(null);

  expect(await failure(() => showRoles())).toBe("redirect:/login?next=%2Fadmin%2Froles");
});

test("the history lists what was decided, with who decided it and the note", async () => {
  render(await HistoryPage({ searchParams: Promise.resolve({ page: "1" }) }));

  expect(get.mock.calls[0][1].get("history")).toBe("true");
  expect(screen.getByText("Done")).toBeTruthy();
  expect(screen.getByText(/Done by Pat President/)).toBeTruthy();
  expect(screen.getByText("Note: ok")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
  expect(screen.getByText("Page 1 of 1")).toBeTruthy();
});

test("the history pages through, and a bad page number falls back", async () => {
  get.mockResolvedValue({ items: [change({ status: "rejected" })], total: 45, limit: 20, offset: 20 });

  render(await HistoryPage({ searchParams: Promise.resolve({ page: "2" }) }));
  expect(get.mock.calls[0][1].get("offset")).toBe("20");
  expect(screen.getByRole("link", { name: "Newer" }).getAttribute("href")).toBe("/admin/roles/history?page=1");
  expect(screen.getByRole("link", { name: "Older" }).getAttribute("href")).toBe("/admin/roles/history?page=3");
  cleanup();

  get.mockClear();
  render(await HistoryPage({ searchParams: Promise.resolve({ page: "zzz" }) }));
  expect(get.mock.calls[0][1].get("offset")).toBe("0");
});

// --- the request page ---------------------------------------------------------------------------

test("only someone who may ask sees the request form", async () => {
  me = officer(["roles.confirm"]);

  await newPage();

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("the form asks for an office, a person and a reason, and passes the search on", async () => {
  await newPage({ q: "chidi" });

  expect(get.mock.calls.find((call) => call[0] === "/admin/roles/people")![1].get("q")).toBe("chidi");
  expect(screen.getByLabelText(/Find a member/)).toHaveProperty("value", "chidi");
  const office = screen.getByLabelText("Office") as HTMLSelectElement;
  expect([...office.options].map((option) => option.textContent)).toEqual(["Choose an office", "Super Admin (Tech)", "Treasurer", "Secretary"]);
  expect(screen.getByLabelText("Who receives the office")).toBeTruthy();
  expect(screen.queryByLabelText("Who gives the office up")).toBeNull();
  expect(screen.getByLabelText(/Reason/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send for Confirmation" })).toBeTruthy();
});

test("a hand over asks who gives the office up, and a revoke lists current holders", async () => {
  await newPage();

  fireEvent.click(screen.getByRole("radio", { name: /Hand an office over/ }));
  const giver = screen.getByLabelText("Who gives the office up") as HTMLSelectElement;
  expect([...giver.options].map((option) => option.textContent)).toContain("Old Treasurer (IU-2026-0003) — Treasurer");
  expect([...giver.options].map((option) => option.textContent)).toContain("Account eeeeeeee (no member record) — Treasurer");

  fireEvent.click(screen.getByRole("radio", { name: /Take an office away/ }));
  expect(screen.queryByLabelText("Who gives the office up")).toBeNull();
  const loser = screen.getByLabelText("Who loses the office") as HTMLSelectElement;
  expect([...loser.options].map((option) => option.textContent)).toContain("Tech Person (IU-2026-0001) — Super Admin (Tech)");
  expect([...loser.options].map((option) => option.textContent)).not.toContain("Chidi Eze (IU-2026-0002)");
});

test("no member who can sign in is said so", async () => {
  get.mockImplementation(async (path: string) => (path === "/admin/roles/people" ? { items: [], total: 0, limit: 50, offset: 0 } : roles));

  await newPage({ q: "nobody" });

  expect(screen.getByText(/No member with a sign-in matches that/)).toBeTruthy();
});

// --- asking -------------------------------------------------------------------------------------

const request = (over: Record<string, string> = {}) => form({ kind: "grant", role: "SECRETARY", person: NEW, reason: "New term", ...over });

test("a request is sent with the person and the reason, then the officer is told it waits", async () => {
  postFor.mockResolvedValue({ status: 201, data: change() });

  expect(await failure(() => requestChangeAction({}, request()))).toBe("redirect:/admin/roles?notice=requested");
  expect(postFor).toHaveBeenCalledWith("/admin/roles/changes", "t", { kind: "grant", role: "SECRETARY", target_user_id: NEW, reason: "New term" });
});

test("a hand over sends both people, and ignores a giver typed into any other kind", async () => {
  postFor.mockResolvedValue({ status: 201, data: change() });

  await failure(() => requestChangeAction({}, request({ kind: "handover", role: "TREASURER", from: OLD })));
  expect(postFor.mock.calls[0][2]).toEqual({ kind: "handover", role: "TREASURER", target_user_id: NEW, from_user_id: OLD, reason: "New term" });
  postFor.mockClear();

  await failure(() => requestChangeAction({}, request({ from: OLD })));
  expect(postFor.mock.calls[0][2]).not.toHaveProperty("from_user_id");
});

test("mistakes are caught before anything is sent, and what was typed comes back", async () => {
  const mistakes: Record<string, Record<string, string>> = {
    "kind not offered": { kind: "promote" },
    "no office": { role: "" },
    "an office written another way": { role: "secretary" },
    "an office name too long": { role: "A".repeat(31) },
    "no person": { person: "" },
    "a person that is not an id": { person: "../../x" },
    "no reason": { reason: "   " },
    "a reason too long": { reason: "x".repeat(501) },
    "hidden characters": { reason: "bad\u202etext" },
    "a hand over with no giver": { kind: "handover", from: "" },
    "a hand over with a giver that is not an id": { kind: "handover", from: "nope" },
    "a hand over to the same person": { kind: "handover", from: NEW },
  };
  for (const [name, mistake] of Object.entries(mistakes)) {
    const state = await requestChangeAction({}, request(mistake));
    expect(state.error, name).toBeTruthy();
    expect(state.values?.reason, name).toBe((mistake.reason ?? "New term").trim());
  }
  expect(postFor).not.toHaveBeenCalled();
});

test("the answer decides what the officer is told", async () => {
  const answers: [number, RegExp][] = [
    [403, /involves you/],
    [404, /cannot sign in/],
    [409, /already so/],
    [422, /fewer than two/],
    [500, /could not be sent/],
    [503, /could not be sent/],
  ];
  for (const [status, words] of answers) {
    postFor.mockResolvedValue({ status, data: null });
    const state = await requestChangeAction({}, request());
    expect(state.error, String(status)).toMatch(words);
    expect(state.values?.person).toBe(NEW);
  }
  postFor.mockResolvedValue({ status: 401, data: null });
  expect(await failure(() => requestChangeAction({}, request()))).toBe("redirect:/login?next=%2Fadmin%2Froles%2Fnew");
  postFor.mockRejectedValue(new Error("down"));
  expect((await requestChangeAction({}, request())).error).toMatch(/could not be sent/);
});

// --- deciding -----------------------------------------------------------------------------------

test("confirming, rejecting and taking back go to the right place and say what happened", async () => {
  post.mockResolvedValue(200);

  expect(await failure(() => decideAction(form({ id: ID, decision: "confirm" })))).toBe("redirect:/admin/roles?notice=confirmed");
  expect(post).toHaveBeenLastCalledWith(`/admin/roles/changes/${ID}/confirm`, "t", {});
  expect(await failure(() => decideAction(form({ id: ID, decision: "confirm", note: "Welcome" })))).toBe("redirect:/admin/roles?notice=confirmed");
  expect(post).toHaveBeenLastCalledWith(`/admin/roles/changes/${ID}/confirm`, "t", { note: "Welcome" });
  expect(await failure(() => decideAction(form({ id: ID, decision: "reject", note: "Not now" })))).toBe("redirect:/admin/roles?notice=rejected");
  expect(post).toHaveBeenLastCalledWith(`/admin/roles/changes/${ID}/reject`, "t", { note: "Not now" });
  expect(await failure(() => decideAction(form({ id: ID, decision: "cancel" })))).toBe("redirect:/admin/roles?notice=cancelled");
  expect(post).toHaveBeenLastCalledWith(`/admin/roles/changes/${ID}/cancel`, "t", {});
});

test("rejecting needs a note, and nothing is sent without one", async () => {
  expect(await failure(() => decideAction(form({ id: ID, decision: "reject", note: "  " })))).toBe("redirect:/admin/roles?notice=note");
  expect(post).not.toHaveBeenCalled();
});

test("a bad id, an unknown decision or a bad note never reach the API", async () => {
  expect(await failure(() => decideAction(form({ id: "../x", decision: "confirm" })))).toBe("redirect:/admin/roles");
  expect(await failure(() => decideAction(form({ id: ID, decision: "delete" })))).toBe("redirect:/admin/roles?notice=refused");
  expect(await failure(() => decideAction(form({ id: ID, decision: "confirm", note: "x".repeat(501) })))).toBe("redirect:/admin/roles?notice=refused");
  expect(await failure(() => decideAction(form({ id: ID, decision: "confirm", note: "bad\u202etext" })))).toBe("redirect:/admin/roles?notice=refused");
  expect(post).not.toHaveBeenCalled();
});

test("a refusal is explained and a lost session goes to sign in", async () => {
  const answers: [number, string][] = [
    [403, "own"],
    [404, "changed"],
    [409, "changed"],
    [422, "refused"],
    [500, "failed"],
  ];
  for (const [status, notice] of answers) {
    post.mockResolvedValue(status);
    expect(await failure(() => decideAction(form({ id: ID, decision: "confirm" }))), String(status)).toBe(`redirect:/admin/roles?notice=${notice}`);
  }
  post.mockResolvedValue(401);
  expect(await failure(() => decideAction(form({ id: ID, decision: "confirm" })))).toBe("redirect:/login?next=%2Fadmin%2Froles");
  post.mockRejectedValue(new Error("down"));
  expect(await failure(() => decideAction(form({ id: ID, decision: "confirm" })))).toBe("redirect:/admin/roles?notice=failed");
});

test("the service refuses an id that is not an id without calling the API", async () => {
  expect(await decideChange("../x", "confirm", "")).toBe(404);
  expect(post).not.toHaveBeenCalled();
});
