"use server";

import { redirect } from "next/navigation";

import { ATTENDANCE_REASON_MAX, ATTENDANCE_STATUSES, MEETING_PLACE_MAX, MEETING_TITLE_MAX, type AttendanceStatus } from "@/api/types";
import { MEETING_ERRORS } from "@/content/admin-attendance";
import { UUID_SHAPE } from "@/lib/portal";
import { fromZonedInput } from "@/lib/zoned-time";
import { cancelMeeting, correctStatus, createMeeting, saveRegister, updateMeeting } from "@/services/admin-attendance";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const SECTION = "/admin/attendance";
const statusOf = (value: string) => ATTENDANCE_STATUSES.find((item): item is AttendanceStatus => item === value);

export type MeetingFormValues = { title: string; place: string; starts: string };
export type MeetingFormState = { error?: string; values?: MeetingFormValues };

// Adds a meeting, or changes the one named by "id". What was typed comes back with any error.
export async function saveMeeting(_previous: MeetingFormState, form: FormData): Promise<MeetingFormState> {
  const id = text(form, "id");
  if (id && !UUID_SHAPE.test(id)) redirect(SECTION);
  const values: MeetingFormValues = { title: text(form, "title"), place: text(form, "place"), starts: text(form, "starts") };
  const refuse = (error: string): MeetingFormState => ({ error, values });
  if (!values.title || !values.place || !values.starts) return refuse(MEETING_ERRORS.missing);
  if (values.title.length > MEETING_TITLE_MAX || values.place.length > MEETING_PLACE_MAX) return refuse(MEETING_ERRORS.title);
  const starts_at = fromZonedInput(values.starts);
  if (!starts_at) return refuse(MEETING_ERRORS.time);
  const body = { title: values.title, place: values.place, starts_at };
  if (id) {
    const status = await updateMeeting(id, body).catch(() => 503);
    if (status === 401) redirect(`/login?next=${encodeURIComponent(`${SECTION}/${id}`)}`);
    if (status === 200) redirect(`${SECTION}/${id}?notice=updated`);
    if (status === 409) return refuse(MEETING_ERRORS.changed);
    return refuse(status === 422 ? MEETING_ERRORS.refused : MEETING_ERRORS.failed);
  }
  const { status, data } = await createMeeting(body).catch(() => ({ status: 503, data: null }));
  if (status === 401) redirect(`/login?next=${encodeURIComponent(`${SECTION}/new`)}`);
  if (status === 201 && data) redirect(`${SECTION}/${data.id}?notice=created`);
  return refuse(status === 422 ? MEETING_ERRORS.refused : MEETING_ERRORS.failed);
}

const noticeFor = (status: number, done: string) =>
  status === 200 || status === 201 ? done : status === 409 ? "changed" : status === 422 ? "refused" : "failed";

export async function cancelMeetingAction(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const back = `${SECTION}/${id}`;
  const reason = text(form, "reason");
  if (!reason) redirect(`${back}?notice=reason`);
  if (reason.length > ATTENDANCE_REASON_MAX) redirect(`${back}?notice=refused`);
  const status = await cancelMeeting(id, reason).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(back)}`);
  redirect(`${back}?notice=${noticeFor(status, "cancelled")}`);
}

// Saves the statuses chosen for members not yet marked. Fields are named "s_<member id>"; a member
// with no choice is left for later.
export async function saveRegisterAction(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const back = `${SECTION}/${id}`;
  const entries: { member_id: string; status: AttendanceStatus }[] = [];
  for (const [name, value] of form.entries()) {
    if (!name.startsWith("s_")) continue;
    const memberId = name.slice(2);
    const status = statusOf(String(value));
    if (UUID_SHAPE.test(memberId) && status) entries.push({ member_id: memberId, status });
  }
  if (entries.length === 0) redirect(`${back}?notice=nothing`);
  const status = await saveRegister(id, entries).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(back)}`);
  redirect(`${back}?notice=${noticeFor(status, "saved")}`);
}

export async function correctAction(form: FormData): Promise<void> {
  const id = text(form, "id");
  const memberId = text(form, "member");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const back = `${SECTION}/${id}`;
  const seen = statusOf(text(form, "seen"));
  const next = statusOf(text(form, "status"));
  const reason = text(form, "reason");
  if (!UUID_SHAPE.test(memberId) || !seen || !next) redirect(`${back}?notice=refused`);
  if (!reason) redirect(`${back}?notice=reason`);
  if (reason.length > ATTENDANCE_REASON_MAX || seen === next) redirect(`${back}?notice=refused`);
  const status = await correctStatus(id, memberId, seen, next, reason).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(back)}`);
  redirect(`${back}?notice=${noticeFor(status, "corrected")}`);
}
