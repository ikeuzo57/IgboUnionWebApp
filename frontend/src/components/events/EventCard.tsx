import Link from "next/link";

import type { EventSummary } from "@/api/types";
import { ClockIcon, LeafIcon, PinIcon } from "@/components/icons";
import { dateBlock, formatStart } from "@/lib/format";

// As in the prototype, all chips on a card share a colour and the cards alternate.
const CHIP = ["bg-brand-gold-soft text-brand-gold-dark", "bg-brand-red-soft text-brand-red"];

export function EventImagePlaceholder() {
  // Stand-in until original event photos are supplied. Event images are not shown yet, so
  // an unvalidated stored path never reaches the page.
  return (
    <div
      aria-hidden="true"
      className="flex h-48 w-full items-center justify-center rounded-2xl bg-gradient-to-br from-brand-green to-brand-green-dark text-brand-lime sm:h-44 sm:w-44 lg:h-52 lg:w-52"
    >
      <LeafIcon className="h-12 w-12" />
    </div>
  );
}

export function EventCard({ event, position = 0 }: { event: EventSummary; position?: number }) {
  const date = dateBlock(event.starts_at);
  return (
    <li>
      <article className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
        <div className="shrink-0">
          <EventImagePlaceholder />
        </div>

        <div className="flex gap-4 sm:flex-1">
          <p className="w-14 shrink-0 text-center font-bold uppercase leading-tight" aria-hidden="true">
            <span className="block text-xs tracking-wider">{date.month}</span>
            <span className="block text-3xl">{date.day}</span>
            <span className="block text-xs">{date.year}</span>
          </p>

          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-bold">
              <Link href={`/events/${event.id}`} className="hover:text-brand-green">
                {event.title}
              </Link>
            </h3>
            <p className="mt-2 flex items-center gap-2 text-sm text-muted">
              <ClockIcon className="h-4 w-4 shrink-0" />
              <span>{formatStart(event.starts_at)}</span>
            </p>
            <p className="mt-1 flex items-center gap-2 text-sm text-muted">
              <PinIcon className="h-4 w-4 shrink-0" />
              <span>{event.location}</span>
            </p>
            <p className="mt-2 line-clamp-2 text-sm text-muted">{event.description}</p>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <ul className="flex flex-wrap gap-2" aria-label="Categories">
                {event.categories.map((category) => (
                  <li
                    key={category.code}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${CHIP[position % CHIP.length]}`}
                  >
                    {category.name}
                  </li>
                ))}
              </ul>
              <Link
                href={`/events/${event.id}`}
                aria-label={`View details: ${event.title}`}
                className="rounded-md border-2 border-brand-green/60 px-5 py-1.5 text-sm font-semibold text-brand-green hover:bg-brand-green-soft"
              >
                View Details
              </Link>
            </div>
          </div>
        </div>
      </article>
    </li>
  );
}
