"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { saveSponsor, type SponsorFormState, type SponsorFormValues } from "@/app/admin/sponsors/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { LOGO_CONSENT, LOGO_MAX_BYTES, LOGO_TIP, LOGO_TYPES, SPONSOR_ERRORS, SPONSOR_LIMITS, SPONSOR_ORDER_RANGE } from "@/content/admin-sponsors";

const LOGO_BUTTON = "mt-2 rounded-md border border-brand-red px-3 py-1 font-semibold text-brand-red hover:bg-brand-red-soft";

const EMPTY: SponsorFormValues = { name: "", tagline: "", website_url: "", sort_order: "100", starts_on: "", ends_on: "" };

type Stored = SponsorFormValues & { id: string; version: string; logoUrl?: string | null; hasLogo?: boolean };

export function SponsorForm({ sponsor }: { sponsor?: Stored }) {
  const [tooBig, setTooBig] = useState(false);
  // The address of the file just chosen, held by the browser only. Nothing is sent until Save.
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => () => {
    if (chosen) URL.revokeObjectURL(chosen);
  }, [chosen]);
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
    const large = (file?.size ?? 0) > LOGO_MAX_BYTES;
    if (large) input.value = "";
    setTooBig(large);
    setChosen(file && !large ? URL.createObjectURL(file) : null);
    if (file) setRemoving(false);
  }

  const [state, action, pending] = useActionState<SponsorFormState, FormData>(saveSponsor, {});
  // After a refused save the form shows what was typed, not what is stored.
  const values = state.values ?? sponsor ?? EMPTY;
  const shown = chosen ?? (removing ? null : sponsor?.logoUrl);
  return (
    <form action={action} onReset={() => setChosen(null)} className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      {sponsor ? (
        <>
          <input type="hidden" name="id" value={sponsor.id} />
          <input type="hidden" name="version" value={sponsor.version} />
        </>
      ) : null}
      <label className="block font-semibold">
        Business or sponsor name
        <input name="name" required maxLength={SPONSOR_LIMITS.name} defaultValue={values.name} className={FIELD} />
      </label>
      <label className="block font-semibold">
        Tagline (optional)
        <input name="tagline" maxLength={SPONSOR_LIMITS.tagline} defaultValue={values.tagline} className={FIELD} />
      </label>
      <label className="block font-semibold">
        Website (optional)
        <input type="url" name="website_url" placeholder="https://" maxLength={SPONSOR_LIMITS.website_url} defaultValue={values.website_url} className={FIELD} />
      </label>
      <label className="block font-semibold">
        Position (1 shows first)
        <input type="number" name="sort_order" min={SPONSOR_ORDER_RANGE.min} max={SPONSOR_ORDER_RANGE.max} defaultValue={values.sort_order} className={FIELD} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block font-semibold">
          First day shown (optional)
          <input type="date" name="starts_on" defaultValue={values.starts_on} className={FIELD} />
        </label>
        <label className="block font-semibold">
          Last day shown (optional)
          <input type="date" name="ends_on" defaultValue={values.ends_on} className={FIELD} />
        </label>
      </div>
      <fieldset>
        <legend className="font-semibold">Logo</legend>
        {shown ? (
          <figure className="mt-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local file, or one already sized by the API */}
            <img src={shown} alt={`${chosen ? "The chosen" : "The current"} logo as on the Home page`} className="h-16 w-40 rounded-lg border border-gray-200 object-contain" />
            <figcaption className="mt-1 text-xs text-muted">As on the Home page</figcaption>
          </figure>
        ) : null}
        {chosen ? (
          <button type="button" onClick={clearChosen} className={LOGO_BUTTON}>
            Clear chosen logo
          </button>
        ) : null}
        {!chosen && sponsor?.hasLogo && !removing ? (
          <button type="button" onClick={() => setRemoving(true)} className={LOGO_BUTTON}>
            Delete logo
          </button>
        ) : null}
        {removing ? (
          <div className="mt-2">
            <input type="hidden" name="remove_logo" value="on" />
            <p role="status">The logo will be deleted when you save.</p>
            <button type="button" onClick={() => setRemoving(false)} className={LOGO_BUTTON}>
              Keep the logo
            </button>
          </div>
        ) : null}
        <label className="mt-2 block">
          {sponsor?.hasLogo ? "Replace it with" : "Choose a logo (optional)"}
          <input ref={fileField} type="file" name="logo" accept={LOGO_TYPES} onChange={(change) => choose(change.currentTarget)} className="mt-1 block w-full text-sm" />
        </label>
        <p className="mt-1 text-xs text-muted">JPEG, PNG or WebP, up to 5 MB. {LOGO_CONSENT}</p>
        <p className="mt-1 text-xs text-muted">{LOGO_TIP}</p>
        {tooBig ? (
          <p role="alert" className="mt-1 text-brand-red">
            {SPONSOR_ERRORS.logoSize}
          </p>
        ) : null}
      </fieldset>
      {state.error ? (
        <p role="alert" className="text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
        {sponsor ? "Save Changes" : "Save Sponsor"}
      </button>
    </form>
  );
}
