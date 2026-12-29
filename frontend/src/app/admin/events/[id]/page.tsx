import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EventForm } from "@/components/admin/EventForm";
import { EventPicture } from "@/components/admin/EventPicture";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { EVENT_NOTICES, EVENT_STATUS_LABELS } from "@/content/admin-events";
import { formatRange } from "@/lib/format";
import { mediaUrl } from "@/lib/media";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { toZonedInput } from "@/lib/zoned-time";
import { getAdminEvent, getEventCategories } from "@/services/admin-events";
import { listImages } from "@/services/admin-images";
import { portalUser } from "@/services/portal";

import { cancelEvent, deleteEvent, publishEvent } from "../actions";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Event | Igbo Union of Saint Louis" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

function Act({ action, id, version, label, className }: { action: (form: FormData) => Promise<void>; id: string; version: string; label: string; className: string }) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <button type="submit" className={`rounded-md px-4 py-2 text-sm font-semibold ${className}`}>
        {label}
      </button>
    </form>
  );
}

const DANGER = "border border-brand-red text-brand-red hover:bg-brand-red-soft";

export default async function AdminEventPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const me = await portalUser(`/admin/events/${id}`);
  if (!canOpen(me.permissions, "/admin/events")) return <NoAccess />;
  const event = await getAdminEvent(id);
  if (!event) notFound();
  const categories = await getEventCategories();
  const library = event.can_edit ? await listImages("event", 1) : null;
  const notice = noticeFor(EVENT_NOTICES, (await searchParams).notice);
  const hidden = { id: event.id, version: event.version };
  return (
    <PortalShell permissions={me.permissions} current="/admin/events" title={event.title}>
      <p className="text-sm">
        <Link href="/admin/events" prefetch={false} className="font-semibold text-brand-green underline">
          Back to all events
        </Link>
      </p>
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mt-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      <p className="mt-4 text-sm">
        <strong>{EVENT_STATUS_LABELS[event.status]}</strong>
        <span className="text-muted"> · {formatRange(event.starts_at, event.ends_at)}</span>
      </p>
      {event.can_publish ? (
        <div className="mt-4">
          <Act {...hidden} action={publishEvent} label="Publish Event" className="bg-brand-green text-white hover:bg-brand-green-dark" />
          <p className="mt-1 text-xs text-muted">Save any changes first: this publishes what is saved.</p>
        </div>
      ) : null}
      <div className="mt-4">
        {event.can_edit ? (
          // The key remounts the form after a save, so it shows what is now stored.
          <EventForm
            key={event.version}
            categories={categories}
            event={{
              id: event.id,
              version: event.version,
              title: event.title,
              location: event.location,
              description: event.description,
              starts: toZonedInput(event.starts_at),
              ends: toZonedInput(event.ends_at),
              categories: event.categories,
            }}
          />
        ) : (
          <div className="rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
            <p className="font-semibold">{event.location}</p>
            <p className="mt-2 whitespace-pre-line text-muted">{event.description}</p>
          </div>
        )}
      </div>
      <EventPicture event={event} legacyUrl={event.image_path ? mediaUrl(event.image_path) : null} library={library?.items ?? []} />
      {/* Neither can be undone, so each takes a second click. */}
      {event.can_cancel ? (
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer font-semibold text-brand-red">Cancel this event</summary>
          <p className="my-3 text-muted">It disappears from the public site and cannot be restored.</p>
          <Act {...hidden} action={cancelEvent} label="Yes, Cancel the Event" className={DANGER} />
        </details>
      ) : null}
      {event.can_delete ? (
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer font-semibold text-brand-red">Delete this draft</summary>
          <p className="my-3 text-muted">The draft is removed for good.</p>
          <Act {...hidden} action={deleteEvent} label="Yes, Delete the Draft" className={DANGER} />
        </details>
      ) : null}
    </PortalShell>
  );
}
