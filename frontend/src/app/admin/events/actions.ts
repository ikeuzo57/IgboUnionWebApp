"use server";

import { redirect } from "next/navigation";

import { EVENT_ERRORS } from "@/content/admin-events";
import { UUID_SHAPE } from "@/lib/portal";
import { fromZonedInput } from "@/lib/zoned-time";
import { attachEventPicture, changeEvent, createEvent, updateEvent } from "@/services/admin-events";

export type EventFormValues = {
  title: string;
  location: string;
  description: string;
  starts: string;
  ends: string;
  categories: string[];
};
export type EventFormState = { error?: string; values?: EventFormValues };

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

// Saves a new draft, or the changes to the event named by "id". What was typed comes back with any
// error, so nothing has to be typed twice.
export async function saveEvent(_previous: EventFormState, form: FormData): Promise<EventFormState> {
  const id = text(form, "id");
  const values: EventFormValues = {
    title: text(form, "title"),
    location: text(form, "location"),
    description: text(form, "description"),
    starts: text(form, "starts"),
    ends: text(form, "ends"),
    categories: form.getAll("categories").map(String),
  };
  if (id && !UUID_SHAPE.test(id)) redirect("/admin/events");
  const refuse = (error: string): EventFormState => ({ error, values });
  if (!values.title || !values.location || !values.description || !values.starts || !values.ends) {
    return refuse(EVENT_ERRORS.missing);
  }
  const starts_at = fromZonedInput(values.starts);
  const ends_at = fromZonedInput(values.ends);
  if (!starts_at || !ends_at) return refuse(EVENT_ERRORS.time);
  if (ends_at < starts_at) return refuse(EVENT_ERRORS.order);
  const { title, location, description, categories } = values;
  const event = { title, location, description, categories, starts_at, ends_at };
  const unreachable = { status: 503, data: null };
  const { status, data } = await (id ? updateEvent(id, { ...event, version: text(form, "version") }) : createEvent(event)).catch(() => unreachable);
  if (status === 401) redirect(`/login?next=${encodeURIComponent("/admin/events")}`);
  if (status === 409) return refuse(EVENT_ERRORS.changed);
  if (status === 422 || status === 413) return refuse(EVENT_ERRORS.refused);
  if (!data) return refuse(EVENT_ERRORS.failed);
  redirect(`/admin/events/${data.id}?notice=${id ? "saved" : "created"}`);
}

// Pictures change on their own, straight away, so that a picture from the library is never tied to
// whether the text could be saved. Both name the version the person was looking at.
async function pictureChange(form: FormData, change: (id: string, version: string, asset: string) => Promise<number>, done: string) {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect("/admin/events");
  const page = `/admin/events/${id}`;
  const status = await change(id, text(form, "version"), text(form, "asset")).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  const notice = { 200: done, 404: "pictureGone", 409: "changed", 422: "needsDescription", 503: "noStorage" }[status] ?? "failed";
  redirect(`${page}?notice=${notice}`);
}

export async function choosePicture(form: FormData): Promise<void> {
  await pictureChange(form, attachEventPicture, "pictureSet");
}

export async function removePicture(form: FormData): Promise<void> {
  await pictureChange(form, (id, version) => changeEvent(id, "image/delete", version), "pictureRemoved");
}

const DONE = { publish: "published", cancel: "cancelled", delete: "deleted" } as const;

async function act(action: keyof typeof DONE, form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect("/admin/events");
  const status = await changeEvent(id, action, text(form, "version")).catch(() => 503);
  const page = `/admin/events/${id}`;
  if (status === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  if (status !== 200) redirect(`${page}?notice=${{ 409: "changed", 422: "needsDescription", 503: "noStorage" }[status] ?? "failed"}`);
  redirect(action === "delete" ? "/admin/events?view=drafts&notice=deleted" : `${page}?notice=${DONE[action]}`);
}

export async function publishEvent(form: FormData): Promise<void> {
  await act("publish", form);
}

export async function cancelEvent(form: FormData): Promise<void> {
  await act("cancel", form);
}

export async function deleteEvent(form: FormData): Promise<void> {
  await act("delete", form);
}
