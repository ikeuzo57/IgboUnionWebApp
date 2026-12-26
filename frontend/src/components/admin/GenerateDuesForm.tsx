"use client";

import Link from "next/link";
import { useActionState } from "react";

import { generateDues, type GenerateState } from "@/app/admin/dues/actions";
import { FIELD } from "@/components/auth/AuthCard";

export function GenerateDuesForm({ year }: { year: number }) {
  const [state, action, pending] = useActionState<GenerateState, FormData>(generateDues, {});
  return (
    <form action={action} className="space-y-3 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      <h2 className="font-bold">Add a year of dues</h2>
      <p className="text-muted">Adds the year&apos;s dues for every active member who does not have it yet. Running it again changes nothing already there. Members with no marital status are skipped.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block font-semibold">
          Year
          <select name="year" defaultValue={year} className={FIELD}>
            {[year, year + 1].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-start gap-2 font-semibold">
          <input type="checkbox" name="confirm" required className="mt-1 h-4 w-4 accent-brand-green" />
          I understand a year that is added cannot be taken back.
        </label>
        <button type="submit" disabled={pending} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
          Add Dues for the Year
        </button>
      </div>
      {state.error ? (
        <p role="alert" className="text-brand-red">
          {state.error}
        </p>
      ) : null}
      {state.result ? (
        <div role="status" className="rounded-md bg-brand-green-soft p-3">
          <p>
            {state.result.year}: dues added for {state.result.created} {state.result.created === 1 ? "member" : "members"}.
          </p>
          {state.result.skipped.length > 0 ? (
            <div className="mt-2">
              <p className="font-semibold">Skipped, because their marital status is not set (set it on their member page, then add the year again):</p>
              <ul className="mt-1 list-disc pl-5">
                {state.result.skipped.map((member) => (
                  <li key={member.id}>
                    <Link href={`/admin/members/${member.id}`} prefetch={false} className="font-semibold text-brand-green underline">
                      {member.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
