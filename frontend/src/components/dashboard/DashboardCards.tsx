import type { Dashboard } from "@/api/types";
import { CalendarIcon, DocumentIcon, HeartHandIcon, UsersIcon, WalletIcon } from "@/components/icons";
import { formatCents } from "@/lib/money";

const CARD = "rounded-xl border border-gray-200 bg-white p-4 shadow-sm";

// The five figures across the top. Each says in words what it counts, and the two that are "as of
// today" say so.
export function DashboardCards({ data }: { data: Dashboard }) {
  const { members, dues, attendance } = data;
  return (
    <ul className="grid grid-cols-2 gap-4 lg:grid-cols-5" aria-label="Key figures">
      <li className={CARD}>
        <p className="flex items-center justify-between text-xs font-semibold text-muted">
          Total Members <UsersIcon className="h-6 w-6 text-brand-green" />
        </p>
        <p className="mt-1 text-3xl font-bold">{members.active}</p>
        <p className="text-xs text-brand-green">{members.joined_this_month} joined this month</p>
        <p className="text-[11px] text-muted">Active today</p>
      </li>
      <li className={CARD}>
        <p className="flex items-center justify-between text-xs font-semibold text-muted">
          Dues Collected <WalletIcon className="h-6 w-6 text-brand-red" />
        </p>
        <p className="mt-1 text-3xl font-bold">{formatCents(dues.collected_cents)}</p>
        <p className="text-xs text-muted">
          {dues.hidden_small_group ? "Percentage not shown for a small group" : dues.percent_collected === null ? "Nothing charged in this range" : `${dues.percent_collected}% of what was charged`}
        </p>
      </li>
      <li className={CARD}>
        <p className="flex items-center justify-between text-xs font-semibold text-muted">
          Attendance Rate <DocumentIcon className="h-6 w-6 text-brand-gold" />
        </p>
        <p className="mt-1 text-3xl font-bold">{attendance.rate_percent === null ? "–" : `${attendance.rate_percent}%`}</p>
        <p className="text-xs text-muted">
          {attendance.meetings} {attendance.meetings === 1 ? "meeting" : "meetings"} held
        </p>
      </li>
      <li className={CARD}>
        <p className="flex items-center justify-between text-xs font-semibold text-muted">
          Events Held <CalendarIcon className="h-6 w-6 text-brand-green" />
        </p>
        <p className="mt-1 text-3xl font-bold">{data.events_held}</p>
        <p className="text-xs text-muted">In this range</p>
      </li>
      <li className={`${CARD} col-span-2 lg:col-span-1`}>
        <p className="flex items-center justify-between text-xs font-semibold text-muted">
          Sponsors &amp; Ads <HeartHandIcon className="h-6 w-6 text-brand-red" />
        </p>
        <p className="mt-1 text-3xl font-bold">{data.sponsors_showing}</p>
        <p className="text-xs text-muted">Showing today</p>
      </li>
    </ul>
  );
}
