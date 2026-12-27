import type { AttendanceStatus, MeetingDetail, MeetingList, MeetingSummary, MemberAttendance, MemberCountsPage } from "@/api/types";
import { PAGE_SIZE, UUID_SHAPE } from "@/lib/portal";

import { get, post, postFor } from "./api";
import { accessToken } from "./session";

const yearParams = (year: number | null) => new URLSearchParams(year === null ? {} : { year: String(year) });

export async function listMeetings(year: number | null): Promise<MeetingList | null> {
  const token = await accessToken();
  if (!token) return null;
  return get<MeetingList>("/admin/attendance/meetings", yearParams(year), token);
}

export async function getMeeting(id: string): Promise<MeetingDetail | null> {
  const token = await accessToken();
  if (!token || !UUID_SHAPE.test(id)) return null;
  return get<MeetingDetail>(`/admin/attendance/meetings/${id}`, undefined, token);
}

export async function listMemberCounts(year: number | null, search: string, below: number | null, page: number): Promise<MemberCountsPage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = yearParams(year);
  params.set("limit", String(PAGE_SIZE));
  params.set("offset", String((page - 1) * PAGE_SIZE));
  if (search) params.set("q", search);
  if (below !== null) params.set("below", String(below));
  return get<MemberCountsPage>("/admin/attendance/members", params, token);
}

export async function getMemberAttendance(id: string, year: number | null): Promise<MemberAttendance | null> {
  const token = await accessToken();
  if (!token || !UUID_SHAPE.test(id)) return null;
  return get<MemberAttendance>(`/admin/attendance/members/${id}`, yearParams(year), token);
}

// Each change returns the API's status code, or 401 when there is no session to act with.
export type MeetingBody = { title: string; starts_at: string; place: string };

export async function createMeeting(body: MeetingBody): Promise<{ status: number; data: MeetingSummary | null }> {
  const token = await accessToken();
  if (!token) return { status: 401, data: null };
  return postFor<MeetingSummary>("/admin/attendance/meetings", token, body);
}

export async function updateMeeting(id: string, body: MeetingBody): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/attendance/meetings/${id}`, token, body);
}

export async function cancelMeeting(id: string, reason: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/attendance/meetings/${id}/cancel`, token, { reason });
}

export async function saveRegister(id: string, entries: { member_id: string; status: AttendanceStatus }[]): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/attendance/meetings/${id}/register`, token, { entries });
}

export async function correctStatus(id: string, memberId: string, seen: AttendanceStatus, next: AttendanceStatus, reason: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id) || !UUID_SHAPE.test(memberId)) return 404;
  return post(`/admin/attendance/meetings/${id}/members/${memberId}/correct`, token, { seen_status: seen, new_status: next, reason });
}
