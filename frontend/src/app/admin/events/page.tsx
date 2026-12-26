import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { EVENT_NOTICES, EVENT_STATUS_COLOURS, EVENT_STATUS_LABELS } from "@/content/admin-events";
import { formatDay } from "@/lib/format";
import { EVENT_VIEWS, PAGE_SIZE, canOpen, eventViewFrom, pageFrom, type EventView } from "@/lib/portal";
import { listAdminEvents } from "@/services/admin-events";
import { portalUser } from "@/services/portal";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Events Management | Igbo Union of Saint Louis" };

const SECTION = "/admin/events";
const listUrl = (view: EventView, page = 1) => `${SECTION}?view=${view}${page > 1 ? `&page=${page}` : ""}`;

type Props = { searchParams: Promise<{ view?: string; page?: string; notice?: string }> };

export default async function AdminEventsPage({ searchParams }: Props) {
  const query = await searchParams;
  const view = eventViewFrom(query.view);
  const page = pageFrom(query.page);
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const events = await listAdminEvents(view, page);
  if (!events) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const pages = Math.max(1, Math.ceil(events.total / PAGE_SIZE));
  const notice = noticeFor(EVENT_NOTICES, query.notice);
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Events Management" intro="Events on the public site.">
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mb-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter events" className="flex flex-wrap gap-2">
          {EVENT_VIEWS.map((item) => (
            <Link
              key={item.value}
              href={listUrl(item.value)}
              prefetch={false}
              aria-current={item.value === view ? "true" : undefined}
              className={`rounded-full border px-4 py-1 text-sm font-semibold ${item.value === view ? "border-brand-green bg-brand-green text-white" : "border-gray-300 text-muted"}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        {me.permissions.includes("content.manage") ? (
          <Link href={`${SECTION}/new`} prefetch={false} className="rounded-md bg-brand-green px-4 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark">
            Add Event
          </Link>
        ) : null}
      </div>
      {events.items.length === 0 ? (
        <p className="mt-6 text-muted">No events to show.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">Event</th>
                <th scope="col" className="hidden px-4 py-3 sm:table-cell">Date</th>
                <th scope="col" className="hidden px-4 py-3 lg:table-cell">Location</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {events.items.map((event) => (
                <tr key={event.id} className="border-t border-gray-100">
                  <td className="break-words px-4 py-3">{event.title}</td>
                  <td className="hidden whitespace-nowrap px-4 py-3 sm:table-cell">{formatDay(event.starts_at)}</td>
                  <td className="hidden break-words px-4 py-3 lg:table-cell">{event.location}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${EVENT_STATUS_COLOURS[event.status]}`}>{EVENT_STATUS_LABELS[event.status]}</span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`${SECTION}/${event.id}`} prefetch={false} aria-label={`Open ${event.title}`} className="rounded-md border border-brand-green px-3 py-1 font-semibold text-brand-green hover:bg-brand-green-soft">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 || page > 1 ? (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={listUrl(view, Math.min(page - 1, pages))} prefetch={false} className="font-semibold text-brand-green underline">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={listUrl(view, page + 1)} prefetch={false} className="font-semibold text-brand-green underline">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </PortalShell>
  );
}
