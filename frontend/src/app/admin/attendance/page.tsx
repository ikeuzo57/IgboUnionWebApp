import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { yearFrom } from "@/content/admin-attendance";
import { formatStart } from "@/lib/format";
import { canOpen } from "@/lib/portal";
import { listMeetings } from "@/services/admin-attendance";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Attendance | Igbo Union of Saint Louis" };

const SECTION = "/admin/attendance";

export default async function AdminAttendancePage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const query = await searchParams;
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const meetings = await listMeetings(yearFrom(query.year));
  if (!meetings) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const { year } = meetings;
  const manage = me.permissions.includes("attendance.manage");
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Attendance" intro="The Union's meetings and who came. A register is taken after a meeting starts.">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {manage ? (
          <Link href={`${SECTION}/new`} prefetch={false} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
            Add a Meeting
          </Link>
        ) : null}
        <Link href={`${SECTION}/members?year=${year}`} prefetch={false} className="font-semibold text-brand-green underline">
          Attendance by member
        </Link>
      </div>
      <nav aria-label="Year" className="mt-4 flex items-center gap-4 text-sm">
        <Link href={`${SECTION}?year=${year - 1}`} prefetch={false} className="font-semibold text-brand-green underline">
          {year - 1}
        </Link>
        <span aria-current="true" className="rounded-full bg-brand-green px-4 py-1 font-semibold text-white">
          {year}
        </span>
        <Link href={`${SECTION}?year=${year + 1}`} prefetch={false} className="font-semibold text-brand-green underline">
          {year + 1}
        </Link>
      </nav>
      {meetings.items.length === 0 ? (
        <p className="mt-6 text-muted">No meetings in {year}.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">Meeting</th>
                <th scope="col" className="hidden px-4 py-3 md:table-cell">Place</th>
                <th scope="col" className="px-4 py-3">Marked</th>
                <th scope="col" className="hidden px-4 py-3 sm:table-cell">Present / Excused / Absent</th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {meetings.items.map((meeting) => (
                <tr key={meeting.id} className="border-t border-gray-100">
                  <td className="break-words px-4 py-3">
                    {meeting.title}
                    <span className="block text-xs text-muted">{formatStart(meeting.starts_at)}</span>
                    {meeting.status === "cancelled" ? <span className="mt-1 inline-block rounded bg-gray-100 px-2 py-0.5 text-xs font-semibold text-muted">Cancelled</span> : null}
                  </td>
                  <td className="hidden break-words px-4 py-3 md:table-cell">{meeting.place}</td>
                  <td className="px-4 py-3">{meeting.marked}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    {meeting.counts.present} / {meeting.counts.excused} / {meeting.counts.absent}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`${SECTION}/${meeting.id}`}
                      prefetch={false}
                      aria-label={`Open ${meeting.title}`}
                      className="rounded-md border border-brand-green px-3 py-1 font-semibold text-brand-green hover:bg-brand-green-soft"
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PortalShell>
  );
}
