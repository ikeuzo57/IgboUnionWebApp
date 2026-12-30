import type { Metadata } from "next";
import Link from "next/link";

import { MemberShell } from "@/components/member/MemberShell";
import { AttendanceRing } from "@/components/member/AttendanceRing";
import { NotAMember } from "@/components/member/NotAMember";
import { PaymentStatus } from "@/components/member/PaymentStatus";
import { CalendarIcon, CheckBadgeIcon, ClockIcon, IdCardIcon, PinIcon, TrendIcon } from "@/components/icons";
import { ResponsiveImage } from "@/components/media/ResponsiveImage";
import { DUES_LABELS, HOW_TO_PAY } from "@/content/member";
import { formatCents } from "@/lib/money";
import { dateBlock, formatStart } from "@/lib/format";
import { dayOnly, memberSince, percentOf } from "@/lib/member";
import { mediaUrl, publicSizes } from "@/lib/media";
import { getMyDashboard, memberUser, nextEvents } from "@/services/member";

export const metadata: Metadata = { title: "Member Dashboard | Igbo Union of Saint Louis" };

const CARD = "rounded-xl border border-gray-200 bg-white p-5 shadow-sm";
const VIEW_ALL = "text-sm font-semibold text-brand-green hover:underline";

export default async function MemberDashboardPage() {
  const me = await memberUser("/member");
  const [dashboard, events] = await Promise.all([getMyDashboard(), nextEvents(3).catch(() => ({ items: [], total: 0 }))]);
  if (!dashboard) return <NotAMember />;
  const { member, dues, recent_payments: payments, attendance } = dashboard;
  const held = attendance.present + attendance.excused + attendance.absent;
  const [next] = events.items;
  const picture = next?.image ? publicSizes(next.image) : [];
  const legacy = next?.image_path && picture.length === 0 ? mediaUrl(next.image_path) : null;
  return (
    <MemberShell first={member.first_name} last={member.last_name} permissions={me.permissions} current="/member">
      <h1 className="font-serif text-3xl font-bold">Welcome back, {member.first_name}!</h1>
      <p className="mt-1 text-sm text-muted">Member since {memberSince(member.joined_at)}</p>

      <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Your membership at a glance">
        <li className={CARD}>
          <p className="flex items-center justify-between text-sm font-semibold text-brand-green-dark">
            Dues Status <CheckBadgeIcon className={`h-8 w-8 ${dues.status === "due" ? "text-brand-gold" : "text-brand-green"}`} />
          </p>
          <p className="mt-1 text-xl font-bold">{DUES_LABELS[dues.status]}</p>
          <p className="text-xs text-muted">
            {dues.status === "current" ? (dues.paid_up_year ? `Paid up for ${dues.paid_up_year}` : "Nothing is owed") : null}
            {dues.status === "due" ? `${formatCents(dues.balance_cents)} owed` : null}
            {dues.status === "none" ? "No dues have been charged yet" : null}
            {dues.pending_cents > 0 ? ` · ${formatCents(dues.pending_cents)} awaiting approval` : ""}
          </p>
        </li>
        <li className={CARD}>
          <p className="flex items-center justify-between text-sm font-semibold text-brand-green-dark">
            Attendance <TrendIcon className="h-8 w-8 text-brand-red" />
          </p>
          <p className="mt-1 text-xl font-bold">
            {attendance.present} of {attendance.per_year}
          </p>
          <p className="text-xs text-muted">
            meetings in {attendance.year}
            {held > 0 ? ` · ${percentOf(attendance.present, held)}% of the ${held} held` : ""}
          </p>
        </li>
        <li className={CARD}>
          <p className="flex items-center justify-between text-sm font-semibold text-brand-green-dark">
            Upcoming Events <CalendarIcon className="h-8 w-8 text-brand-gold" />
          </p>
          <p className="mt-1 text-xl font-bold">{events.total}</p>
          <p className="text-xs">
            <Link href="/events" className="text-muted hover:underline">
              See what&apos;s next
            </Link>
          </p>
        </li>
        <li className={CARD}>
          <p className="flex items-center justify-between text-sm font-semibold text-brand-green-dark">
            Membership ID <IdCardIcon className="h-8 w-8 text-brand-green" />
          </p>
          <p className="mt-1 text-xl font-bold">{member.member_no}</p>
          <p className="text-xs text-muted">Active Member</p>
        </li>
      </ul>

      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <section aria-labelledby="next-event" className={CARD}>
          <h2 id="next-event" className="font-bold">
            Next Event
          </h2>
          {next ? (
            <div className="mt-3 grid gap-4 sm:grid-cols-[1fr_16rem]">
              <div>
                <h3 className="font-serif text-2xl font-bold text-brand-green-dark">{next.title}</h3>
                <p className="mt-2 line-clamp-3 text-sm text-muted">{next.description}</p>
                <p className="mt-3 flex items-center gap-2 text-sm text-muted">
                  <ClockIcon className="h-4 w-4 shrink-0" />
                  {formatStart(next.starts_at)}
                </p>
                <p className="mt-1 flex items-center gap-2 text-sm text-muted">
                  <PinIcon className="h-4 w-4 shrink-0" />
                  {next.location}
                </p>
                <Link href={`/events/${next.id}`} className="mt-4 inline-block rounded-md bg-brand-green px-4 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark">
                  Read More
                </Link>
              </div>
              {picture.length > 0 && next.image ? (
                <div className="overflow-hidden rounded-xl">
                  <ResponsiveImage sizes={picture} alt={next.image.decorative ? "" : (next.image.alt_text ?? next.title)} decorative={next.image.decorative} ratio={16 / 10} focal={{ x: next.image.focal_x, y: next.image.focal_y }} displayWidths="(min-width: 640px) 256px, 100vw" />
                </div>
              ) : legacy ? (
                // eslint-disable-next-line @next/next/no-img-element -- one file already sized by the API
                <img src={legacy} alt={next.title} className="aspect-[16/10] w-full rounded-xl object-cover" />
              ) : null}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">No upcoming events are scheduled yet. Check back soon.</p>
          )}
        </section>

        <section aria-labelledby="upcoming" className={CARD}>
          <div className="flex items-center justify-between">
            <h2 id="upcoming" className="font-bold">
              Upcoming Events
            </h2>
            <Link href="/events" className={VIEW_ALL}>
              View all
            </Link>
          </div>
          {events.items.length > 0 ? (
            <ul className="mt-3 space-y-4">
              {events.items.map((event) => {
                const date = dateBlock(event.starts_at);
                return (
                  <li key={event.id} className="flex gap-3">
                    <p aria-hidden="true" className="w-12 shrink-0 rounded-lg bg-brand-green-soft py-1 text-center text-xs font-bold uppercase leading-tight">
                      {date.month}
                      <span className="block text-lg">{date.day}</span>
                    </p>
                    <p className="min-w-0 text-sm">
                      <Link href={`/events/${event.id}`} className="font-bold hover:text-brand-green">
                        {event.title}
                      </Link>
                      <span className="block text-muted">{formatStart(event.starts_at)}</span>
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">Nothing is scheduled yet.</p>
          )}
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section aria-labelledby="payments" className={CARD}>
          <div className="flex items-center justify-between">
            <h2 id="payments" className="font-bold">
              My Dues Payment History
            </h2>
            <Link href="/member/dues" prefetch={false} className={VIEW_ALL}>
              View all
            </Link>
          </div>
          {payments.length > 0 ? (
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="pb-2 font-semibold">Year</th>
                  <th scope="col" className="pb-2 font-semibold">Amount</th>
                  <th scope="col" className="pb-2 font-semibold">Status</th>
                  <th scope="col" className="pb-2 font-semibold">Date Paid</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id} className="border-t border-gray-100">
                    <td className="py-2">{payment.received_on.slice(0, 4)}</td>
                    <td className="py-2">{formatCents(payment.total_cents)}</td>
                    <td className="py-2">
                      <PaymentStatus payment={payment} />
                    </td>
                    <td className="py-2">{dayOnly(payment.received_on)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-3 text-sm text-muted">No payments are recorded yet.</p>
          )}
        </section>

        <section aria-labelledby="attendance" className={CARD}>
          <div className="flex items-center justify-between">
            <h2 id="attendance" className="font-bold">
              My Attendance Overview
            </h2>
            <Link href="/member/attendance" prefetch={false} className={VIEW_ALL}>
              View all
            </Link>
          </div>
          <div className="mt-3">
            <AttendanceRing present={attendance.present} excused={attendance.excused} absent={attendance.absent} />
          </div>
        </section>

        <section aria-labelledby="links" className={CARD}>
          <h2 id="links" className="font-bold">
            Quick Links
          </h2>
          <ul className="mt-3 space-y-3 text-sm font-semibold">
            <li>
              <Link href="/member/dues#how-to-pay" prefetch={false} className="hover:text-brand-green">
                How to pay your dues
              </Link>
            </li>
            <li>
              <Link href="/member/attendance" prefetch={false} className="hover:text-brand-green">
                View Attendance
              </Link>
            </li>
            <li>
              <Link href="/gallery" className="hover:text-brand-green">
                Visit Gallery
              </Link>
            </li>
          </ul>
          <p className="mt-4 text-xs text-muted">{HOW_TO_PAY}</p>
        </section>
      </div>
    </MemberShell>
  );
}
