"use client";

import { useActionState } from "react";

import { saveMeeting, type MeetingFormState, type MeetingFormValues } from "@/app/admin/attendance/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { MEETING_PLACE_MAX, MEETING_TITLE_MAX } from "@/api/types";

type Props = { meeting?: { id: string } & MeetingFormValues };

// Adds a meeting, or changes one nobody has been marked at yet.
export function MeetingForm({ meeting }: Props) {
  const [state, action, pending] = useActionState<MeetingFormState, FormData>(saveMeeting, {});
  const values = state.values ?? meeting ?? { title: "General meeting", place: "", starts: "" };
  return (
    <form action={action} className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      {meeting ? <input type="hidden" name="id" value={meeting.id} /> : null}
      <label className="block font-semibold">
        Title
        <input name="title" required maxLength={MEETING_TITLE_MAX} defaultValue={values.title} className={FIELD} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block font-semibold">
          Date and time (St. Louis time)
          <input type="datetime-local" name="starts" required defaultValue={values.starts} className={FIELD} />
        </label>
        <label className="block font-semibold">
          Place
          <input name="place" required maxLength={MEETING_PLACE_MAX} defaultValue={values.place} className={FIELD} />
        </label>
      </div>
      {state.error ? (
        <p role="alert" className="text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
        {meeting ? "Save Changes" : "Add Meeting"}
      </button>
    </form>
  );
}
