import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { MeetingDetail, MeetingList, Me, MemberAttendance, MemberCountsPage } from "@/api/types";

const ID = "11111111-2222-3333-4444-555555555555";
const MEMBER = "99999999-2222-3333-4444-555555555555";
const OTHER = "88888888-2222-3333-4444-555555555555";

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

import { cancelMeetingAction, correctAction, saveMeeting, saveRegisterAction } from "@/app/admin/attendance/actions";
import MeetingPage from "@/app/admin/attendance/[id]/page";
import MembersPage from "@/app/admin/attendance/members/page";
import MemberPage from "@/app/admin/attendance/members/[id]/page";
import NewMeetingPage from "@/app/admin/attendance/new/page";
import ListPage from "@/app/admin/attendance/page";
import { belowFrom, yearFrom } from "@/content/admin-attendance";
import { visibleSections } from "@/lib/portal";

const officer = (permissions: string[]): Me => ({ id: "me", email: "o@example.org", roles: ["SECRETARY"], permissions, mfa_required: true, mfa_verified: true });
const counts = { present: 2, excused: 1, absent: 0 };

const meetings: MeetingList = {
  year: 2026,
  items: [{ id: ID, title: "Monthly general meeting", starts_at: "2026-03-14T00:00:00Z", place: "Community hall", status: "scheduled", marked: 3, counts }],
};
const meeting: MeetingDetail = {
  id: ID,
  title: "Monthly general meeting",
  starts_at: "2026-03-14T00:00:00Z",
  place: "Community hall",
  status: "scheduled",
  cancel_reason: null,
  can_take_register: true,
  can_edit: false,
  counts,
  entries: [
    { member_id: MEMBER, member_no: "IU-2026-0001", first_name: "Ada", last_name: "Obi", member_status: "active", status: "present" },
    { member_id: OTHER, member_no: "IU-2026-0002", first_name: "Bayo", last_name: "Eze", member_status: "active", status: null },
  ],
};
const members: MemberCountsPage = {
  year: 2026,
  per_year: 10,
  items: [{ id: MEMBER, member_no: "IU-2026-0001", first_name: "Ada", last_name: "Obi", present: 7, excused: 1, absent: 2 }],
  total: 1,
  limit: 20,
  offset: 0,
};
const attendance: MemberAttendance = {
  year: 2026,
  per_year: 10,
  member_id: MEMBER,
  member_no: "IU-2026-0001",
  first_name: "Ada",
  last_name: "Obi",
  member_status: "active",
  present: 7,
  excused: 1,
  absent: 2,
  meetings: [
    { meeting_id: ID, title: "March <b>meeting</b>", starts_at: "2026-03-14T00:00:00Z", status: "present" },
    { meeting_id: OTHER, title: "April meeting", starts_at: "2026-04-14T00:00:00Z", status: null },
  ],
  adjustments: [{ meeting_id: ID, title: "March meeting", old_status: "absent", new_status: "present", reason: "Typed <i>wrong</i>", changed_at: "2026-03-20T00:00:00Z" }],
};

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const showMeeting = async (query: Record<string, string> = {}) => render(await MeetingPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(query) }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  me = officer(["attendance.manage"]);
  get.mockImplementation(async (path: string) => {
    if (path === "/admin/attendance/meetings") return meetings;
    if (path === "/admin/attendance/members") return members;
    if (path.startsWith("/admin/attendance/members/")) return attendance;
    return meeting;
  });
});

test("attendance is offered to the Secretary and the readers, and to nobody else", () => {
  expect(visibleSections(["attendance.manage"]).map((s) => s.href)).toContain("/admin/attendance");
  expect(visibleSections(["view.all"]).map((s) => s.href)).toContain("/admin/attendance");
  for (const permissions of [["dues.manage"], ["members.read"], ["content.manage"], ["messages.manage"]]) {
    expect(visibleSections(permissions).map((s) => s.href)).not.toContain("/admin/attendance");
  }
});

test("the year and the 'fewer than' number fall back safely", () => {
  expect(yearFrom("2026")).toBe(2026);
  for (const bad of ["1999", "2101", "x", "20.5", undefined]) expect(yearFrom(bad)).toBeNull();
  expect(belowFrom("3")).toBe(3);
  for (const bad of ["-1", "101", "x", "", undefined]) expect(belowFrom(bad)).toBeNull();
});

test("the meetings of a year are listed with who was marked", async () => {
  render(await ListPage({ searchParams: Promise.resolve({ year: "2026" }) }));

  expect((get.mock.calls[0][1] as URLSearchParams).get("year")).toBe("2026");
  expect(screen.getByText("Monthly general meeting")).toBeTruthy();
  expect(screen.getByText("2 / 1 / 0")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Add a Meeting" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open Monthly general meeting" }).getAttribute("href")).toBe(`/admin/attendance/${ID}`);
  expect(screen.getByRole("link", { name: "2025" })).toBeTruthy();
});

test("a reader sees the meetings but is not offered anything to change", async () => {
  me = officer(["view.all"]);

  render(await ListPage({ searchParams: Promise.resolve({}) }));
  expect(screen.queryByRole("link", { name: "Add a Meeting" })).toBeNull();
  cleanup();

  await showMeeting();
  expect(screen.queryByRole("button", { name: "Save Register" })).toBeNull();
  expect(screen.queryByText("Correct")).toBeNull();
  expect(post).not.toHaveBeenCalled();
  cleanup();

  render(await NewMeetingPage());
  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
});

test("someone without permission is told so and nothing is asked for", async () => {
  me = officer(["dues.manage"]);

  render(await ListPage({ searchParams: Promise.resolve({}) }));

  expect(screen.getByRole("heading", { name: "You do not have access to this page" })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});

test("the register lists members not yet marked, and those marked can be corrected", async () => {
  await showMeeting();

  const register = screen.getByRole("heading", { name: /Take the register/ }).closest("section")!;
  expect(within(register).getByText("Bayo Eze")).toBeTruthy();
  expect(within(register).queryByText("Ada Obi")).toBeNull();
  expect(within(register).getAllByRole("radio")).toHaveLength(3);
  const marked = screen.getByRole("heading", { name: /Marked/ }).closest("section")!;
  expect(within(marked).getByText("Ada Obi")).toBeTruthy();
  expect(within(marked).getByText("Correct")).toBeTruthy();
});

test("the search hides rows without losing what was chosen, and one button marks the rest present", async () => {
  await showMeeting();

  const bayo = screen.getAllByRole("radio").find((radio) => (radio as HTMLInputElement).value === "excused") as HTMLInputElement;
  fireEvent.click(bayo);
  fireEvent.change(screen.getByLabelText("Find a member"), { target: { value: "zzz" } });
  expect(screen.getByText("Bayo Eze").closest("li")!.hasAttribute("hidden")).toBe(true);
  fireEvent.change(screen.getByLabelText("Find a member"), { target: { value: "" } });
  expect(bayo.checked).toBe(true);

  // Someone already given a status keeps it when the rest are marked present.
  fireEvent.click(screen.getByRole("button", { name: "Mark Everyone Left as Present" }));
  expect(bayo.checked).toBe(true);
  cleanup();

  await showMeeting();
  fireEvent.click(screen.getByRole("button", { name: "Mark Everyone Left as Present" }));
  const present = screen.getAllByRole("radio").find((radio) => (radio as HTMLInputElement).value === "present") as HTMLInputElement;
  expect(present.checked).toBe(true);
});

test("a meeting that has not started has no register yet", async () => {
  get.mockResolvedValue({ ...meeting, can_take_register: false, entries: [{ ...meeting.entries[1] }] });

  await showMeeting();

  expect(screen.getByText("The register can be taken once the meeting has started.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Save Register" })).toBeNull();
});

test("a meeting nobody was marked at can be changed or cancelled", async () => {
  get.mockResolvedValue({ ...meeting, can_edit: true, counts: { present: 0, excused: 0, absent: 0 }, entries: [meeting.entries[1]] });

  await showMeeting();

  expect(screen.getByRole("button", { name: "Save Changes" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Yes, Cancel the Meeting" })).toBeTruthy();
});

test("a cancelled meeting shows why and offers nothing", async () => {
  get.mockResolvedValue({ ...meeting, status: "cancelled", cancel_reason: "Hall <b>closed</b>", can_take_register: false, can_edit: false, entries: [] });

  await showMeeting();

  expect(screen.getByText(/Hall <b>closed<\/b>/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Save Register" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Yes, Cancel the Meeting" })).toBeNull();
});

test("an odd notice name in the address shows no notice", async () => {
  await showMeeting({ notice: "constructor" });
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("members are listed as attended out of ten, with the excused and absent counts", async () => {
  render(await MembersPage({ searchParams: Promise.resolve({ year: "2026", q: "ada", below: "3", page: "1" }) }));

  const params = get.mock.calls[0][1] as URLSearchParams;
  expect(Object.fromEntries(params)).toMatchObject({ year: "2026", q: "ada", below: "3", limit: "20", offset: "0" });
  expect(screen.getByText("7/10")).toBeTruthy();
  const row = screen.getByText("Ada Obi").closest("tr")!;
  expect(within(row).getByText("1")).toBeTruthy();
  expect(within(row).getByText("2")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open Ada Obi" }).getAttribute("href")).toBe(`/admin/attendance/members/${MEMBER}?year=2026`);
});

test("a member's page shows their count, the meetings held and the corrections, as plain text", async () => {
  render(await MemberPage({ params: Promise.resolve({ id: MEMBER }), searchParams: Promise.resolve({ year: "2026" }) }));

  expect(screen.getByText("7/10")).toBeTruthy();
  expect(screen.getByText("Excused 1 · Absent 2")).toBeTruthy();
  expect(screen.getByText("March <b>meeting</b>")).toBeTruthy();
  expect(screen.getByText("Not marked")).toBeTruthy();
  expect(screen.getByText(/Typed <i>wrong<\/i>/)).toBeTruthy();
});

test("a page for an address that is not an id is not found", async () => {
  await expect(MeetingPage({ params: Promise.resolve({ id: "nope" }), searchParams: Promise.resolve({}) })).rejects.toThrow("not-found");
  await expect(MemberPage({ params: Promise.resolve({ id: "nope" }), searchParams: Promise.resolve({}) })).rejects.toThrow("not-found");
  expect(get).not.toHaveBeenCalled();
});

test("adding a meeting sends the time as a moment and goes to the new meeting", async () => {
  postFor.mockResolvedValue({ status: 201, data: { id: ID } });

  await expect(saveMeeting({}, form({ title: "General meeting", place: "Hall", starts: "2026-03-14T19:00" }))).rejects.toThrow(`redirect:/admin/attendance/${ID}?notice=created`);

  expect(postFor).toHaveBeenCalledWith("/admin/attendance/meetings", "t", { title: "General meeting", place: "Hall", starts_at: "2026-03-15T00:00:00.000Z" });
});

test("a meeting form with something missing or wrong keeps what was typed", async () => {
  const typed = { title: "General meeting", place: "", starts: "2026-03-14T19:00" };
  const state = await saveMeeting({}, form(typed));
  expect(state.error).toMatch(/title, the date and time, and the place/);
  expect(state.values).toEqual(typed);

  expect((await saveMeeting({}, form({ ...typed, place: "Hall", starts: "2026-03-08T02:30" }))).error).toMatch(/not valid/);
  expect((await saveMeeting({}, form({ ...typed, place: "x".repeat(121) }))).error).toMatch(/120 characters/);
  expect(postFor).not.toHaveBeenCalled();
});

test("changing a meeting that someone has since marked says so", async () => {
  post.mockResolvedValue(409);

  const state = await saveMeeting({}, form({ id: ID, title: "T", place: "P", starts: "2026-03-14T19:00" }));

  expect(state.error).toMatch(/can no longer be changed/);
});

test("saving the register sends only the members given a status", async () => {
  post.mockResolvedValue(200);

  await expect(saveRegisterAction(form({ id: ID, [`s_${MEMBER}`]: "present", [`s_${OTHER}`]: "excused", "s_not-an-id": "present", [`s_${ID}`]: "late", other: "x" }))).rejects.toThrow(`redirect:/admin/attendance/${ID}?notice=saved`);

  expect(post).toHaveBeenCalledWith(`/admin/attendance/meetings/${ID}/register`, "t", {
    entries: [
      { member_id: MEMBER, status: "present" },
      { member_id: OTHER, status: "excused" },
    ],
  });
});

test("an empty register is not sent", async () => {
  await expect(saveRegisterAction(form({ id: ID }))).rejects.toThrow(`?notice=nothing`);
  expect(post).not.toHaveBeenCalled();
});

test("a correction needs a different status and a reason, and keeps both in what it sends", async () => {
  post.mockResolvedValue(200);
  const good = { id: ID, member: MEMBER, seen: "absent", status: "present", reason: "Wrote the wrong box" };

  await expect(correctAction(form({ ...good, reason: " " }))).rejects.toThrow("?notice=reason");
  await expect(correctAction(form({ ...good, status: "absent" }))).rejects.toThrow("?notice=refused");
  await expect(correctAction(form({ ...good, status: "late" }))).rejects.toThrow("?notice=refused");
  await expect(correctAction(form({ ...good, member: "nope" }))).rejects.toThrow("?notice=refused");
  expect(post).not.toHaveBeenCalled();

  await expect(correctAction(form(good))).rejects.toThrow("?notice=corrected");
  expect(post).toHaveBeenCalledWith(`/admin/attendance/meetings/${ID}/members/${MEMBER}/correct`, "t", { seen_status: "absent", new_status: "present", reason: "Wrote the wrong box" });
});

test("a refusal because someone changed it first is explained", async () => {
  post.mockResolvedValue(409);

  await expect(correctAction(form({ id: ID, member: MEMBER, seen: "absent", status: "present", reason: "x" }))).rejects.toThrow("?notice=changed");
  await expect(cancelMeetingAction(form({ id: ID, reason: "Storm" }))).rejects.toThrow("?notice=changed");
});

test("cancelling needs a reason", async () => {
  await expect(cancelMeetingAction(form({ id: ID, reason: "" }))).rejects.toThrow("?notice=reason");
  expect(post).not.toHaveBeenCalled();
});
