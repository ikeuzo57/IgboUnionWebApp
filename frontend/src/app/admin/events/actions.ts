"use server";

import { redirect } from "next/navigation";

import { EVENT_ERRORS } from "@/content/admin-events";
import { UUID_SHAPE } from "@/lib/portal";
import { fromZonedInput } from "@/lib/zoned-time";
import { changeEvent, createEvent } from "@/services/admin-events";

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
  if (!values.title || !values.location || !values.description || !values.starts || !values.ends) {
    return { error: EVENT_ERRORS.missing, values };
  }
  const starts_at = fromZonedInput(values.starts);
  const ends_at = fromZonedInput(values.ends);
  if (!starts_at || !ends_at) return { error: EVENT_ERRORS.time, values };
  if (ends_at < starts_at) return { error: EVENT_ERRORS.order, values };
  const { title, location, description, categories } = values;
  const event = { title, location, description, categories, starts_at, ends_at };
  const status = await (id ? changeEvent(id, "update", { ...event, version: text(form, "version") }) : createEvent(event)).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent("/admin/events")}`);
  if (status === 409) return { error: EVENT_ERRORS.changed, values };
  if (status === 422 || status === 413) return { error: EVENT_ERRORS.refused, values };
  if (status !== (id ? 200 : 201)) return { error: EVENT_ERRORS.failed, values };
  redirect(id ? `/admin/events/${id}?notice=saved` : "/admin/events?view=drafts&notice=created");
}

const DONE = { publish: "published", cancel: "cancelled", delete: "deleted" } as const;

async function act(action: keyof typeof DONE, form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect("/admin/events");
  const status = await changeEvent(id, action, { version: text(form, "version") }).catch(() => 503);
  const page = `/admin/events/${id}`;
  if (status === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  if (status !== 200) redirect(`${page}?notice=${status === 409 ? "changed" : "failed"}`);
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
