import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ATTENDANCE_REASON_MAX, ATTENDANCE_STATUSES } from "@/api/types";
import { MeetingForm } from "@/components/admin/MeetingForm";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { RegisterForm } from "@/components/admin/RegisterForm";
import { FIELD } from "@/components/auth/AuthCard";
import { ATTENDANCE_NOTICES, STATUS_COLOURS, STATUS_LABELS } from "@/content/admin-attendance";
import { formatStart } from "@/lib/format";
import { noticeFor } from "@/lib/notices";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { toZonedInput } from "@/lib/zoned-time";
import { getMeeting } from "@/services/admin-attendance";
import { portalUser } from "@/services/portal";

import { cancelMeetingAction, correctAction } from "../actions";

export const metadata: Metadata = { title: "Meeting | Igbo Union of Saint Louis" };

const SECTION = "/admin/attendance";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

export default async function AdminMeetingPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const me = await portalUser(`${SECTION}/${id}`);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const meeting = await getMeeting(id);
  if (!meeting) notFound();
  const notice = noticeFor(ATTENDANCE_NOTICES, (await searchParams).notice);
  const manage = me.permissions.includes("attendance.manage");
  const open = meeting.entries.filter((row) => row.status === null && row.member_status === "active");
  const marked = meeting.entries.filter((row) => row.status !== null);
  const correctable = manage && meeting.status === "scheduled";
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title={meeting.title} intro={`${formatStart(meeting.starts_at)} · ${meeting.place}`}>
      <p className="text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to attendance
        </Link>
      </p>
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mt-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      {meeting.status === "cancelled" ? (
        <p className="mt-4 rounded-md bg-gray-100 p-3 text-sm">
          <span className="font-semibold">This meeting was cancelled.</span> {meeting.cancel_reason}
        </p>
      ) : (
        <p className="mt-4 text-sm">
          Present {meeting.counts.present} · Excused {meeting.counts.excused} · Absent {meeting.counts.absent}
        </p>
      )}
      {manage && meeting.can_edit ? (
        <section aria-labelledby="edit" className="mt-6">
          <h2 id="edit" className="mb-2 font-bold">
            Meeting details
          </h2>
          <MeetingForm meeting={{ id: meeting.id, title: meeting.title, place: meeting.place, starts: toZonedInput(meeting.starts_at) }} />
        </section>
      ) : null}
      {manage && meeting.status === "scheduled" && !meeting.can_take_register ? (
        <p className="mt-6 rounded-md bg-brand-gold-soft p-3 text-sm">The register can be taken once the meeting has started.</p>
      ) : null}
      {manage && meeting.can_take_register && open.length > 0 ? (
        <section aria-labelledby="register" className="mt-6">
          <h2 id="register" className="mb-2 font-bold">
            Take the register ({open.length} not yet marked)
          </h2>
          <RegisterForm meetingId={meeting.id} rows={open} />
        </section>
      ) : null}
      {meeting.can_take_register && open.length === 0 && marked.length > 0 ? <p className="mt-6 text-sm text-muted">Everyone has been marked.</p> : null}
      {marked.length > 0 ? (
        <section aria-labelledby="marked" className="mt-6">
          <h2 id="marked" className="mb-2 font-bold">
            Marked ({marked.length})
          </h2>
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white p-2 text-sm shadow-sm">
            {marked.map((row) => (
              <li key={row.member_id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>
                    {row.first_name} {row.last_name}
                    <span className="block text-xs text-muted">{row.member_no}</span>
                  </span>
                  {row.status ? <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_COLOURS[row.status]}`}>{STATUS_LABELS[row.status]}</span> : null}
                </div>
                {correctable && row.status ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer font-semibold text-brand-green">Correct</summary>
                    <form action={correctAction} className="mt-2 grid gap-3 sm:grid-cols-[auto_1fr_auto] sm:items-end">
                      <input type="hidden" name="id" value={meeting.id} />
                      <input type="hidden" name="member" value={row.member_id} />
                      <input type="hidden" name="seen" value={row.status} />
                      <label className="block font-semibold">
                        Change to
                        <select name="status" required defaultValue="" className={FIELD}>
                          <option value="" disabled>
                            Select one
                          </option>
                          {ATTENDANCE_STATUSES.filter((status) => status !== row.status).map((status) => (
                            <option key={status} value={status}>
                              {STATUS_LABELS[status]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block font-semibold">
                        Reason
                        <input name="reason" required maxLength={ATTENDANCE_REASON_MAX} className={FIELD} />
                      </label>
                      <button type="submit" className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
                        Save Correction
                      </button>
                    </form>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {manage && meeting.can_edit ? (
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer font-semibold text-brand-red">Cancel this meeting</summary>
          <p className="my-3 text-muted">A cancelled meeting stays on the list with the reason, and cannot be restored.</p>
          <form action={cancelMeetingAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="id" value={meeting.id} />
            <label className="block min-w-60 flex-1 font-semibold">
              Reason
              <input name="reason" required maxLength={ATTENDANCE_REASON_MAX} className={FIELD} />
            </label>
            <button type="submit" className="rounded-md bg-brand-red px-4 py-2 font-semibold text-white">
              Yes, Cancel the Meeting
            </button>
          </form>
        </details>
      ) : null}
    </PortalShell>
  );
}
