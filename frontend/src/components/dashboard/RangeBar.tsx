import Link from "next/link";

import { FIELD } from "@/components/auth/AuthCard";
import { PRESETS, rangeQuery, rangeText, type Range } from "@/lib/dashboard";

// The date range: three presets and custom dates. A plain form and links, so it works without
// scripts and the chosen range is in the address.
export function RangeBar({ range }: { range: Range }) {
  return (
    <section aria-labelledby="range" className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-xl border border-gray-200 bg-white p-4 text-sm">
      <div>
        <h2 id="range" className="font-bold">
          Date range
        </h2>
        <p className="text-muted">{rangeText(range)}</p>
      </div>
      <ul className="flex flex-wrap gap-2 font-semibold">
        {PRESETS.map((preset) => (
          <li key={preset.value}>
            <Link
              href={`/admin/dashboard${rangeQuery({ preset: preset.value, start: "", end: "" })}`}
              prefetch={false}
              aria-current={range.preset === preset.value ? "page" : undefined}
              className={`rounded-md border px-3 py-1.5 ${range.preset === preset.value ? "border-brand-green bg-brand-green text-white" : "border-gray-300 hover:bg-brand-green-soft"}`}
            >
              {preset.label}
            </Link>
          </li>
        ))}
      </ul>
      <form action="/admin/dashboard" className="flex flex-wrap items-end gap-2">
        <label className="font-semibold">
          From
          <input type="date" name="from" required defaultValue={range.start} className={`${FIELD} mt-0 w-auto`} />
        </label>
        <label className="font-semibold">
          To
          <input type="date" name="to" required defaultValue={range.end} className={`${FIELD} mt-0 w-auto`} />
        </label>
        <button type="submit" className="rounded-md border border-brand-green px-3 py-2 font-semibold text-brand-green hover:bg-brand-green-soft">
          Apply
        </button>
      </form>
    </section>
  );
}
