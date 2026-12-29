"use client";

import { useActionState } from "react";

import { saveSponsor, type SponsorFormState, type SponsorFormValues } from "@/app/admin/sponsors/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { SPONSOR_LIMITS, SPONSOR_ORDER_RANGE } from "@/content/admin-sponsors";

const EMPTY: SponsorFormValues = { name: "", tagline: "", website_url: "", sort_order: "100", starts_on: "", ends_on: "" };

type Stored = SponsorFormValues & { id: string; version: string };

export function SponsorForm({ sponsor }: { sponsor?: Stored }) {
  const [state, action, pending] = useActionState<SponsorFormState, FormData>(saveSponsor, {});
  // After a refused save the form shows what was typed, not what is stored.
  const values = state.values ?? sponsor ?? EMPTY;
  return (
    <form action={action} className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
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
