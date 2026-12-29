"use client";

import { useActionState } from "react";

import type { Category } from "@/api/types";
import { saveEvent, type EventFormState, type EventFormValues } from "@/app/admin/events/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { EVENT_LIMITS } from "@/content/admin-events";

const EMPTY: EventFormValues = { title: "", location: "", description: "", starts: "", ends: "", categories: [] };

type Stored = EventFormValues & { id: string; version: string };

export function EventForm({ categories, event }: { categories: Category[]; event?: Stored }) {
  const [state, action, pending] = useActionState<EventFormState, FormData>(saveEvent, {});
  // After a refused save the form shows what was typed, not what is stored.
  const values = state.values ?? event ?? EMPTY;
  return (
    <form action={action} className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      {event ? (
        <>
          <input type="hidden" name="id" value={event.id} />
          <input type="hidden" name="version" value={event.version} />
        </>
      ) : null}
      <label className="block font-semibold">
        Title
        <input name="title" required maxLength={EVENT_LIMITS.title} defaultValue={values.title} className={FIELD} />
      </label>
      <label className="block font-semibold">
        Location
        <input name="location" required maxLength={EVENT_LIMITS.location} defaultValue={values.location} className={FIELD} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block font-semibold">
          Starts (St. Louis time)
          <input type="datetime-local" name="starts" required defaultValue={values.starts} className={FIELD} />
        </label>
        <label className="block font-semibold">
          Ends (St. Louis time)
          <input type="datetime-local" name="ends" required defaultValue={values.ends} className={FIELD} />
        </label>
      </div>
      <label className="block font-semibold">
        Description
        <textarea name="description" required rows={6} maxLength={EVENT_LIMITS.description} defaultValue={values.description} className={FIELD} />
      </label>
      <fieldset>
        <legend className="font-semibold">Categories</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {categories.map((category) => (
            <label key={category.code} className="flex items-center gap-2">
              <input type="checkbox" name="categories" value={category.code} defaultChecked={values.categories.includes(category.code)} />
              {category.name}
            </label>
          ))}
        </div>
      </fieldset>
      {state.error ? (
        <p role="alert" className="text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
        {event ? "Save Changes" : "Save Draft"}
      </button>
    </form>
  );
}
