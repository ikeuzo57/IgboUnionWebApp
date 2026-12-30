import type { Dashboard } from "@/api/types";
import { BEST_NOTE, DUES_NOTE, GROWTH_NOTE, SMALL_GROUP } from "@/content/admin-dashboard";
import { linePoints } from "@/lib/dashboard";
import { formatDay } from "@/lib/format";
import { formatCents } from "@/lib/money";

const CARD = "rounded-xl border border-gray-200 bg-white p-5 shadow-sm";
const SHORT = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const monthName = (month: string, withYear: boolean) => `${SHORT.format(new Date(`${month}-01T00:00:00Z`))}${withYear ? ` ${month.slice(2, 4)}` : ""}`;

// Members who had joined by each month's end, as a line. Drawn as plain SVG, with the numbers also
// written in a table for people who cannot see the picture.
export function GrowthChart({ growth }: { growth: Dashboard["growth"] }) {
  const width = 400;
  const height = 200;
  const points = linePoints(growth.map((point) => point.members), width, height);
  // A long range names the year and labels only some months, so the labels do not run together.
  const withYear = growth.length > 12;
  const every = Math.max(1, Math.ceil(growth.length / 12));
  const low = Math.min(...growth.map((point) => point.members));
  const high = Math.max(...growth.map((point) => point.members));
  return (
    <section aria-labelledby="growth" className={CARD}>
      <h2 id="growth" className="font-bold">
        Membership Growth
      </h2>
      {growth.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No months to show in this range.</p>
      ) : (
        <>
          <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 w-full" role="img" aria-label={`Members by month, from ${low} to ${high}`}>
            <line x1="24" y1={height - 24} x2={width - 24} y2={height - 24} stroke="#e5e7eb" />
            <text x="2" y="30" fontSize="11" fill="#6b7280">{high}</text>
            <text x="2" y={height - 26} fontSize="11" fill="#6b7280">{low}</text>
            {points.length > 1 ? <polyline fill="none" stroke="#2f7d32" strokeWidth="2.5" points={points.map((point) => `${point.x},${point.y}`).join(" ")} /> : null}
            {points.map((point, index) => (
              <g key={growth[index].month}>
                <circle cx={point.x} cy={point.y} r="4" fill="#2f7d32" />
                {index % every === 0 ? <text x={point.x} y={height - 6} fontSize="10" textAnchor="middle" fill="#6b7280">{monthName(growth[index].month, withYear)}</text> : null}
              </g>
            ))}
          </svg>
          <table className="sr-only">
            <caption>Members by month</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Members</th>
              </tr>
            </thead>
            <tbody>
              {growth.map((point) => (
                <tr key={point.month}>
                  <th scope="row">{point.month}</th>
                  <td>{point.members}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="mt-2 text-xs text-muted">{GROWTH_NOTE}</p>
    </section>
  );
}

// Collected (green) and pending (gold) as a share of what was charged (the whole ring).
export function DuesRing({ dues }: { dues: Dashboard["dues"] }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const charged = dues.charged_cents ?? 0;
  const collected = charged > 0 ? Math.min(dues.collected_cents / charged, 1) * circumference : 0;
  const pending = charged > 0 ? ((dues.pending_cents ?? 0) / charged) * circumference : 0;
  return (
    <section aria-labelledby="dues-ring" className={CARD}>
      <h2 id="dues-ring" className="font-bold">
        Dues Collection Overview
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-6">
        <div className="relative h-36 w-36 shrink-0">
          <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label={dues.hidden_small_group ? "Not shown for a small group" : dues.percent_collected === null ? "Nothing charged in this range" : `${dues.percent_collected}% of what was charged is collected`}>
            <circle cx="70" cy="70" r={radius} fill="none" stroke="#e5e7eb" strokeWidth="16" />
            {collected > 0 ? <circle cx="70" cy="70" r={radius} fill="none" stroke="#2f7d32" strokeWidth="16" strokeDasharray={`${collected} ${circumference - collected}`} /> : null}
            {pending > 0 ? <circle cx="70" cy="70" r={radius} fill="none" stroke="#d8a818" strokeWidth="16" strokeDasharray={`${pending} ${circumference - pending}`} strokeDashoffset={-collected} /> : null}
          </svg>
          <p className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-bold">{dues.percent_collected === null ? "–" : `${dues.percent_collected}%`}</span>
            <span className="text-xs text-muted">Collected</span>
          </p>
        </div>
        <ul className="space-y-2 text-sm">
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="h-3 w-3 rounded-full bg-[#2f7d32]" />
            <span className="w-24">Collected</span>
            <span className="font-semibold">{formatCents(dues.collected_cents)}</span>
          </li>
          {dues.hidden_small_group ? null : (
            <>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-3 w-3 rounded-full bg-brand-gold" />
                <span className="w-24">Pending</span>
                <span className="font-semibold">{formatCents(dues.pending_cents ?? 0)}</span>
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-3 w-3 rounded-full bg-gray-300" />
                <span className="w-24">Total Goal</span>
                <span className="font-semibold">{formatCents(dues.charged_cents ?? 0)}</span>
              </li>
            </>
          )}
        </ul>
      </div>
      {dues.awaiting_approval_cents !== null && dues.awaiting_approval_cents > 0 ? <p className="mt-3 text-xs text-brand-gold-dark">{formatCents(dues.awaiting_approval_cents)} more is recorded and waiting for a second officer to approve it (not counted above).</p> : null}
      {dues.hidden_small_group ? <p className="mt-3 text-xs text-muted">{SMALL_GROUP}</p> : null}
      <p className="mt-2 text-xs text-muted">{DUES_NOTE}</p>
    </section>
  );
}

// The best attended general meetings, in the prototype's bar list. The bar and the number both say it.
export function BestMeetings({ meetings }: { meetings: Dashboard["best_meetings"] }) {
  const most = Math.max(1, ...meetings.map((meeting) => meeting.present));
  return (
    <section aria-labelledby="best" className={CARD}>
      <h2 id="best" className="font-bold">
        Best Attended Meetings
      </h2>
      {meetings.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No attendance has been recorded in this range.</p>
      ) : (
        <ol className="mt-3 space-y-3 text-sm">
          {meetings.map((meeting, index) => (
            <li key={`${meeting.starts_at}-${index}`}>
              <p className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {meeting.title} <span className="text-xs text-muted">· {formatDay(meeting.starts_at)}</span>
                </span>
                <span className="shrink-0 font-semibold">{meeting.present} present</span>
              </p>
              <div aria-hidden="true" className="mt-1 h-1.5 rounded-full bg-gray-100">
                <div className="h-1.5 rounded-full bg-brand-green" style={{ width: `${(meeting.present / most) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-xs text-muted">{BEST_NOTE}</p>
    </section>
  );
}
