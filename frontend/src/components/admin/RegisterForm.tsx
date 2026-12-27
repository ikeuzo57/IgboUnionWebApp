"use client";

import { useRef, useState } from "react";

import { ATTENDANCE_STATUSES, type RegisterRow } from "@/api/types";
import { saveRegisterAction } from "@/app/admin/attendance/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { SEARCH_MAX, STATUS_LABELS } from "@/content/admin-attendance";

// The members not yet marked, with a choice for each. Members left without a choice are not saved,
// so the register can be finished later. The search only hides rows: what was chosen is kept.
export function RegisterForm({ meetingId, rows }: { meetingId: string; rows: RegisterRow[] }) {
  const form = useRef<HTMLFormElement>(null);
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const shown = (row: RegisterRow) => !words || `${row.first_name} ${row.last_name} ${row.member_no}`.toLowerCase().includes(words);

  function markRestPresent() {
    if (!form.current) return;
    for (const row of rows) {
      const none = ATTENDANCE_STATUSES.every((status) => !form.current?.querySelector<HTMLInputElement>(`input[name="s_${row.member_id}"][value="${status}"]`)?.checked);
      if (none) {
        const present = form.current.querySelector<HTMLInputElement>(`input[name="s_${row.member_id}"][value="present"]`);
        if (present) present.checked = true;
      }
    }
  }

  return (
    <form ref={form} action={saveRegisterAction} className="rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      <input type="hidden" name="id" value={meetingId} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-60 flex-1 font-semibold">
          Find a member
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} maxLength={SEARCH_MAX} placeholder="Name or member number" className={FIELD} />
        </label>
        <button type="button" onClick={markRestPresent} className="rounded-md border border-brand-green px-4 py-2 font-semibold text-brand-green hover:bg-brand-green-soft">
          Mark Everyone Left as Present
        </button>
      </div>
      <ul className="mt-4 divide-y divide-gray-100">
        {rows.map((row) => (
          <li key={row.member_id} hidden={!shown(row)} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="min-w-40">
              {row.first_name} {row.last_name}
              <span className="block text-xs text-muted">{row.member_no}</span>
            </span>
            <fieldset className="flex gap-4">
              <legend className="sr-only">
                Status for {row.first_name} {row.last_name}
              </legend>
              {ATTENDANCE_STATUSES.map((status) => (
                <label key={status} className="flex items-center gap-1">
                  <input type="radio" name={`s_${row.member_id}`} value={status} className="h-4 w-4 accent-brand-green" />
                  {STATUS_LABELS[status]}
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ul>
      <button type="submit" className="mt-4 rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
        Save Register
      </button>
      <p className="mt-2 text-xs text-muted">Only the members you choose a status for are saved. A saved status can only be changed later with a reason.</p>
    </form>
  );
}
