import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { NOT_MARKED, STATUS_COLOURS, STATUS_LABELS, yearFrom } from "@/content/admin-attendance";
import { formatDay } from "@/lib/format";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { getMemberAttendance } from "@/services/admin-attendance";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Member attendance | Igbo Union of Saint Louis" };

const SECTION = "/admin/attendance";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ year?: string }> };

export default async function AdminMemberAttendancePage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const here = `${SECTION}/members/${id}`;
  const me = await portalUser(here);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const attendance = await getMemberAttendance(id, yearFrom((await searchParams).year));
  if (!attendance) notFound();
  const { year } = attendance;
  return (
    <PortalShell
      permissions={me.permissions}
      current={SECTION}
      title={`${attendance.first_name} ${attendance.last_name}`}
      intro={`${attendance.member_no}${attendance.member_status === "inactive" ? " (inactive)" : ""} · ${year}`}
    >
      <p className="text-sm">
        <Link href={`${SECTION}/members?year=${year}`} prefetch={false} className="font-semibold text-brand-green underline">
          Back to attendance by member
        </Link>
        {" · "}
        <Link href={`/admin/members/${attendance.member_id}`} prefetch={false} className="font-semibold text-brand-green underline">
          Member record
        </Link>
      </p>
      <nav aria-label="Year" className="mt-4 flex items-center gap-4 text-sm">
        <Link href={`${here}?year=${year - 1}`} prefetch={false} className="font-semibold text-brand-green underline">
          {year - 1}
        </Link>
        <span aria-current="true" className="rounded-full bg-brand-green px-4 py-1 font-semibold text-white">
          {year}
        </span>
        <Link href={`${here}?year=${year + 1}`} prefetch={false} className="font-semibold text-brand-green underline">
          {year + 1}
        </Link>
      </nav>
      <section aria-labelledby="count" className="mt-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
        <h2 id="count" className="font-bold">
          Attended
        </h2>
        <p className="mt-2 text-3xl font-bold text-brand-green">
          {attendance.present}/{attendance.per_year}
        </p>
        <p className="mt-1 text-muted">
          Excused {attendance.excused} · Absent {attendance.absent}
        </p>
      </section>
      <section aria-labelledby="meetings" className="mt-6">
        <h2 id="meetings" className="mb-2 font-bold">
          Meetings held in {year}
        </h2>
        {attendance.meetings.length === 0 ? (
          <p className="text-sm text-muted">No meetings have been held in {year}.</p>
        ) : (
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white p-2 text-sm shadow-sm">
            {attendance.meetings.map((meeting) => (
              <li key={meeting.meeting_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <Link href={`${SECTION}/${meeting.meeting_id}`} prefetch={false} className="font-semibold text-brand-green underline">
                  {meeting.title}
                  <span className="ml-2 font-normal text-muted">{formatDay(meeting.starts_at)}</span>
                </Link>
                {meeting.status ? (
                  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_COLOURS[meeting.status]}`}>{STATUS_LABELS[meeting.status]}</span>
                ) : (
                  <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-semibold text-muted">{NOT_MARKED}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {attendance.adjustments.length > 0 ? (
        <section aria-labelledby="corrections" className="mt-6">
          <h2 id="corrections" className="mb-2 font-bold">
            Corrections
          </h2>
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white p-2 text-sm shadow-sm">
            {attendance.adjustments.map((item, index) => (
              <li key={`${item.meeting_id}-${item.changed_at}-${index}`} className="px-4 py-3">
                {item.title}: {STATUS_LABELS[item.old_status]} to {STATUS_LABELS[item.new_status]}
                <span className="block text-xs text-muted">
                  {formatDay(item.changed_at)} · {item.reason}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </PortalShell>
  );
}
