import type { Metadata } from "next";
import Link from "next/link";

import { AttendanceRing } from "@/components/member/AttendanceRing";
import { MemberShell } from "@/components/member/MemberShell";
import { NotAMember } from "@/components/member/NotAMember";
import { ATTENDANCE_NOTE, STATUS_LABELS } from "@/content/member";
import { formatStart } from "@/lib/format";
import { getMyAttendance, getMyDashboard, memberUser } from "@/services/member";

export const metadata: Metadata = { title: "My Attendance | Igbo Union of Saint Louis" };

const CARD = "rounded-xl border border-gray-200 bg-white p-5 shadow-sm";
const FIRST_YEAR = 2000;

// A year from the address, or the current one when it is missing or not a sensible year.
function yearFrom(value: string | undefined): number | undefined {
  const year = Number(value);
  return Number.isInteger(year) && year >= FIRST_YEAR && year <= 2100 ? year : undefined;
}

export default async function MyAttendancePage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const me = await memberUser("/member/attendance");
  const requested = yearFrom((await searchParams).year);
  const [attendance, dashboard] = await Promise.all([getMyAttendance(requested), getMyDashboard()]);
  if (!attendance || !dashboard) return <NotAMember />;
  const { member } = dashboard;
  const current = dashboard.attendance.year;
  const years = [current, current - 1, current - 2].filter((year) => year >= FIRST_YEAR);
  return (
    <MemberShell first={member.first_name} last={member.last_name} permissions={me.permissions} current="/member/attendance">
      <h1 className="font-serif text-3xl font-bold">Attendance</h1>
      <p className="mt-1 text-sm text-muted">{ATTENDANCE_NOTE}</p>

      <nav aria-label="Year" className="mt-4">
        <ul className="flex gap-2 text-sm font-semibold">
          {years.map((year) => (
            <li key={year}>
              <Link
                href={year === current ? "/member/attendance" : `/member/attendance?year=${year}`}
                prefetch={false}
                aria-current={year === attendance.year ? "page" : undefined}
                className={`rounded-md border px-3 py-1.5 ${year === attendance.year ? "border-brand-green bg-brand-green text-white" : "border-gray-300 text-ink hover:bg-brand-green-soft"}`}
              >
                {year}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="summary" className={`${CARD} mt-6`}>
        <h2 id="summary" className="font-bold">
          {attendance.present} of {attendance.per_year} meetings attended in {attendance.year}
        </h2>
        <div className="mt-4">
          <AttendanceRing present={attendance.present} excused={attendance.excused} absent={attendance.absent} />
        </div>
      </section>

      <section aria-labelledby="meetings" className={`${CARD} mt-6 overflow-x-auto`}>
        <h2 id="meetings" className="font-bold">
          Meetings held so far
        </h2>
        {attendance.meetings.length > 0 ? (
          <table className="mt-3 w-full min-w-[24rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="pb-2 font-semibold">Meeting</th>
                <th scope="col" className="pb-2 font-semibold">When</th>
                <th scope="col" className="pb-2 font-semibold">You were</th>
              </tr>
            </thead>
            <tbody>
              {attendance.meetings.map((meeting) => (
                <tr key={meeting.meeting_id} className="border-t border-gray-100">
                  <th scope="row" className="py-2 text-left font-semibold">{meeting.title}</th>
                  <td className="py-2">{formatStart(meeting.starts_at)}</td>
                  <td className="py-2">{meeting.status ? STATUS_LABELS[meeting.status] : "Not marked"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-3 text-sm text-muted">No meetings have been held in {attendance.year} yet.</p>
        )}
      </section>
    </MemberShell>
  );
}
