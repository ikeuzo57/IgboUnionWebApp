import { STATUS_LABELS } from "@/content/member";
import { percentOf } from "@/lib/member";

// Present, excused and absent as a ring, with the counts beside it. The percentage is of the
// meetings held so far; the colours are never the only signal, because every count is also written.
const SEGMENTS = [
  { key: "present", stroke: "#2f7d32", dot: "bg-[#2f7d32]" },
  { key: "excused", stroke: "#d8a818", dot: "bg-brand-gold" },
  { key: "absent", stroke: "#ad0503", dot: "bg-brand-red" },
] as const;

type Props = { present: number; excused: number; absent: number };

export function AttendanceRing({ present, excused, absent }: Props) {
  const counts = { present, excused, absent };
  const held = present + excused + absent;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label={`Attendance: ${present} present, ${excused} excused, ${absent} absent`}>
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#e5e7eb" strokeWidth="16" />
          {held > 0
            ? SEGMENTS.map(({ key, stroke }) => {
                const length = (counts[key] / held) * circumference;
                const piece = (
                  <circle key={key} cx="70" cy="70" r={radius} fill="none" stroke={stroke} strokeWidth="16" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} />
                );
                offset += length;
                return counts[key] > 0 ? piece : null;
              })
            : null}
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold">{held > 0 ? `${percentOf(present, held)}%` : "–"}</span>
          <span className="text-xs text-muted">Attendance</span>
        </p>
      </div>
      <ul className="space-y-2 text-sm">
        {SEGMENTS.map(({ key, dot }) => (
          <li key={key} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-3 w-3 rounded-full ${dot}`} />
            <span className="w-16">{STATUS_LABELS[key]}</span>
            <span className="font-semibold">
              {counts[key]}
              {held > 0 ? ` (${percentOf(counts[key], held)}%)` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
