"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import type { Category } from "@/api/types";
import { saveEvent, type EventFormState, type EventFormValues } from "@/app/admin/events/actions";
import { PicturePreview } from "@/components/admin/PicturePreview";
import { FIELD } from "@/components/auth/AuthCard";
import { EVENT_ERRORS, EVENT_LIMITS, IMAGE_MAX_BYTES, IMAGE_TYPES, PHOTO_CONSENT, PICTURE_SIZE_TIP } from "@/content/admin-events";

const PICTURE_BUTTON = "mt-2 rounded-md border border-brand-red px-3 py-1 font-semibold text-brand-red hover:bg-brand-red-soft";

const EMPTY: EventFormValues = { title: "", location: "", description: "", starts: "", ends: "", categories: [] };

type Stored = EventFormValues & { id: string; version: string; imageUrl?: string | null; hasImage?: boolean };

export function EventForm({ categories, event }: { categories: Category[]; event?: Stored }) {
  const [tooBig, setTooBig] = useState(false);

  // The address of the file just chosen, held by the browser only. Nothing is sent until Save.
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => () => {
    if (chosen) URL.revokeObjectURL(chosen);
  }, [chosen]);

  // Said at once, and the file dropped, rather than sending something that will be refused.
  const fileField = useRef<HTMLInputElement>(null);
  // Marked for deletion. Like every other change, it happens when the form is saved.
  const [removing, setRemoving] = useState(false);

  function clearChosen() {
    if (fileField.current) fileField.current.value = "";
    setChosen(null);
    setTooBig(false);
  }

  function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    const large = (file?.size ?? 0) > IMAGE_MAX_BYTES;
    if (large) input.value = "";
    setTooBig(large);
    setChosen(file && !large ? URL.createObjectURL(file) : null);
    if (file) setRemoving(false);
  }
  const [state, action, pending] = useActionState<EventFormState, FormData>(saveEvent, {});
  // After a refused save the form shows what was typed, not what is stored.
  const values = state.values ?? event ?? EMPTY;
  const shown = chosen ?? (removing ? null : event?.imageUrl);
  return (
    <form action={action} onReset={() => setChosen(null)} className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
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
      <fieldset>
        <legend className="font-semibold">Picture</legend>
        {shown ? <PicturePreview url={shown} chosen={chosen !== null} /> : null}
        {chosen ? (
          <button type="button" onClick={clearChosen} className={PICTURE_BUTTON}>
            Clear chosen picture
          </button>
        ) : null}
        {!chosen && event?.hasImage && !removing ? (
          <button type="button" onClick={() => setRemoving(true)} className={PICTURE_BUTTON}>
            Delete picture
          </button>
        ) : null}
        {removing ? (
          <div className="mt-2">
            <input type="hidden" name="remove_image" value="on" />
            <p role="status">The picture will be deleted when you save.</p>
            <button type="button" onClick={() => setRemoving(false)} className={PICTURE_BUTTON}>
              Keep the picture
            </button>
          </div>
        ) : null}
        <label className="mt-2 block">
          {event?.hasImage ? "Replace it with" : "Choose a picture (optional)"}
          <input ref={fileField} type="file" name="image" accept={IMAGE_TYPES} onChange={(change) => choose(change.currentTarget)} className="mt-1 block w-full text-sm" />
        </label>
        <p className="mt-1 text-xs text-muted">JPEG, PNG or WebP, up to 5 MB. {PHOTO_CONSENT}</p>
        <p className="mt-1 text-xs text-muted">{PICTURE_SIZE_TIP}</p>
        {tooBig ? (
          <p role="alert" className="mt-1 text-brand-red">
            {EVENT_ERRORS.pictureSize}
          </p>
        ) : null}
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
