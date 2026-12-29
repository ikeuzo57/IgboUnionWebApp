import Link from "next/link";

import type { EventSummary } from "@/api/types";
import { ArrowRightIcon, ClockIcon, LeafIcon, PinIcon } from "@/components/icons";
import { dateBlock, formatStart } from "@/lib/format";
import { ResponsiveImage } from "@/components/media/ResponsiveImage";
import { mediaUrl, publicSizes } from "@/lib/media";

function HomeEventCard({ event }: { event: EventSummary }) {
  const date = dateBlock(event.starts_at);
  const sizes = event.image ? publicSizes(event.image) : [];
  const picture = sizes.length === 0 && event.image_path ? mediaUrl(event.image_path) : null;
  return (
    <li>
      <article className="flex h-full flex-col">
        <div className="relative flex h-44 items-center justify-center rounded-xl bg-gradient-to-br from-brand-green to-brand-green-dark text-brand-lime">
          {event.image && sizes.length > 0 ? (
            // The frame is wide and short on this page, so the focal point decides what is kept.
            <div className="h-full w-full overflow-hidden rounded-xl">
              <ResponsiveImage fill sizes={sizes} alt={event.image.alt_text ?? event.title} decorative={event.image.decorative} focal={{ x: event.image.focal_x, y: event.image.focal_y }} displayWidths="(min-width: 768px) 33vw, 100vw" />
            </div>
          ) : picture ? (
            // eslint-disable-next-line @next/next/no-img-element -- served by Storage, already sized by the API
            <img src={picture} alt={event.title} className="h-full w-full rounded-xl object-cover" />
          ) : (
            <LeafIcon className="h-12 w-12" />
          )}
          <p aria-hidden="true" className="absolute -bottom-6 left-4 rounded-lg bg-white px-3 py-1.5 text-center font-bold uppercase leading-tight text-ink shadow">
            <span className="block text-xs">{date.month}</span>
            <span className="block text-2xl">{date.day}</span>
          </p>
        </div>
        <h3 className="mt-9 text-lg font-bold">
          <Link href={`/events/${event.id}`} className="hover:text-brand-green">
            {event.title}
          </Link>
        </h3>
        <p className="mt-2 flex items-center gap-2 text-sm text-muted">
          <ClockIcon className="h-4 w-4 shrink-0" />
          {formatStart(event.starts_at)}
        </p>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted">
          <PinIcon className="h-4 w-4 shrink-0" />
          {event.location}
        </p>
        <p className="mt-2 line-clamp-3 flex-1 text-sm text-muted">{event.description}</p>
        <Link
          href={`/events/${event.id}`}
          aria-label={`Learn more: ${event.title}`}
          className="mt-4 self-start rounded-md border-2 border-brand-green/60 px-5 py-1.5 text-sm font-semibold text-brand-green hover:bg-brand-green-soft"
        >
          Learn More
        </Link>
      </article>
    </li>
  );
}

// events is null when the API could not be reached; the rest of the page still works.
export function UpcomingEvents({ events }: { events: EventSummary[] | null }) {
  return (
    <section aria-labelledby="upcoming-heading">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <h2 id="upcoming-heading" className="flex items-center gap-4 font-serif text-3xl font-bold">
          Upcoming Events <span aria-hidden="true" className="hidden h-0.5 w-10 bg-brand-gold sm:block" />
        </h2>
        <Link href="/events" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-green hover:underline">
          View all events <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>

      {events === null ? (
        <p role="alert" className="mt-6 rounded-xl bg-brand-red-soft p-6 text-brand-red">
          We couldn&apos;t load events right now. Please try again in a moment.
        </p>
      ) : events.length === 0 ? (
        <p className="mt-6 rounded-xl bg-brand-green-soft p-6">
          No upcoming events are scheduled yet. Check back soon, or browse{" "}
          <Link href="/events?tab=past" className="font-semibold text-brand-green underline">
            past events
          </Link>
          .
        </p>
      ) : (
        <ul className="mt-6 grid gap-8 md:grid-cols-3">
          {events.map((event) => (
            <HomeEventCard key={event.id} event={event} />
          ))}
        </ul>
      )}
    </section>
  );
}
