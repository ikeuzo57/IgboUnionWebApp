"use server";

import { redirect } from "next/navigation";

import { SPONSOR_ERRORS, SPONSOR_ORDER_RANGE } from "@/content/admin-sponsors";
import { UUID_SHAPE } from "@/lib/portal";
import { changeSponsor, createSponsor, updateSponsor } from "@/services/admin-sponsors";

export type SponsorFormValues = {
  name: string;
  tagline: string;
  website_url: string;
  sort_order: string;
  starts_on: string;
  ends_on: string;
};
export type SponsorFormState = { error?: string; values?: SponsorFormValues };

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

// Saves a new sponsor, or the changes to the one named by "id". What was typed comes back with
// any error, so nothing has to be typed twice.
export async function saveSponsor(_previous: SponsorFormState, form: FormData): Promise<SponsorFormState> {
  const id = text(form, "id");
  if (id && !UUID_SHAPE.test(id)) redirect("/admin/sponsors");
  const values: SponsorFormValues = {
    name: text(form, "name"),
    tagline: text(form, "tagline"),
    website_url: text(form, "website_url"),
    sort_order: text(form, "sort_order"),
    starts_on: text(form, "starts_on"),
    ends_on: text(form, "ends_on"),
  };
  const refuse = (error: string): SponsorFormState => ({ error, values });
  const sort_order = Number(values.sort_order || 100);
  if (!values.name) return refuse(SPONSOR_ERRORS.missing);
  if (!Number.isInteger(sort_order) || sort_order < SPONSOR_ORDER_RANGE.min || sort_order > SPONSOR_ORDER_RANGE.max) {
    return refuse(SPONSOR_ERRORS.position);
  }
  if (values.website_url && !values.website_url.startsWith("https://")) return refuse(SPONSOR_ERRORS.address);
  if (values.starts_on && values.ends_on && values.ends_on < values.starts_on) return refuse(SPONSOR_ERRORS.order);
  const sponsor = {
    name: values.name,
    tagline: values.tagline || null,
    website_url: values.website_url || null,
    sort_order,
    starts_on: values.starts_on || null,
    ends_on: values.ends_on || null,
  };
  const { status, data } = await (id ? updateSponsor(id, { ...sponsor, version: text(form, "version") }) : createSponsor(sponsor)).catch(() => ({
    status: 503,
    data: null,
  }));
  if (status === 401) redirect(`/login?next=${encodeURIComponent("/admin/sponsors")}`);
  if (status === 409) return refuse(SPONSOR_ERRORS.changed);
  if (status === 422 || status === 413) return refuse(SPONSOR_ERRORS.refused);
  if (!data) return refuse(SPONSOR_ERRORS.failed);
  redirect(`/admin/sponsors/${data.id}?notice=${id ? "saved" : "created"}`);
}

async function act(action: "publish" | "hide", form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect("/admin/sponsors");
  const status = await changeSponsor(id, action, text(form, "version")).catch(() => 503);
  const page = `/admin/sponsors/${id}`;
  if (status === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  if (status !== 200) redirect(`${page}?notice=${status === 409 ? "changed" : "failed"}`);
  redirect(`${page}?notice=${action === "publish" ? "published" : "hidden"}`);
}

export async function publishSponsor(form: FormData): Promise<void> {
  await act("publish", form);
}

export async function hideSponsor(form: FormData): Promise<void> {
  await act("hide", form);
}
