"use client";

import { useActionState } from "react";

import { ALBUM_TITLE_MAX, GALLERY_CATEGORIES, type EventChoice } from "@/api/types";
import { saveAlbum, type AlbumFormState, type AlbumFormValues } from "@/app/admin/gallery/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { formatDay } from "@/lib/format";

type Stored = AlbumFormValues & { id: string; version: string };

// Adds an album, or changes the title, category and event of one. The album's photos are managed on
// its own page below.
export function AlbumForm({ album, events }: { album?: Stored; events: EventChoice[] }) {
  const [state, action, pending] = useActionState<AlbumFormState, FormData>(saveAlbum, {});
  // After a refused save the form shows what was typed, not what is stored.
  const values = state.values ?? album ?? { title: "", category: "", event_id: "" };
  // An event that is no longer among the latest still has to show, so it is not dropped by saving.
  const known = events.some((event) => event.id === values.event_id);
  return (
    <form action={action} className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      {album ? (
        <>
          <input type="hidden" name="id" value={album.id} />
          <input type="hidden" name="version" value={album.version} />
        </>
      ) : null}
      <label className="block font-semibold">
        Album title
        <input name="title" required maxLength={ALBUM_TITLE_MAX} defaultValue={values.title} className={FIELD} />
      </label>
      <label className="block font-semibold">
        Category
        <select name="category" required defaultValue={values.category} className={FIELD}>
          <option value="" disabled>
            Select one
          </option>
          {GALLERY_CATEGORIES.map((category) => (
            <option key={category.value} value={category.value}>
              {category.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block font-semibold">
        Event (optional)
        <select name="event_id" defaultValue={values.event_id} className={FIELD}>
          <option value="">Not linked to an event</option>
          {values.event_id && !known ? <option value={values.event_id}>The linked event</option> : null}
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.title} ({formatDay(event.starts_at)})
            </option>
          ))}
        </select>
      </label>
      {state.error ? (
        <p role="alert" className="text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
        {album ? "Save Changes" : "Create Album"}
      </button>
    </form>
  );
}
