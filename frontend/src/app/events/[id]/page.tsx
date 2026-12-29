import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EventImage } from "@/components/events/EventImage";
import { ClockIcon, PinIcon } from "@/components/icons";
import { eventsHref } from "@/lib/events-query";
import { formatRange } from "@/lib/format";
import { getEvent } from "@/services/events";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getEvent((await params).id);
  if (!event) return { title: "Event not found | Igbo Union of Saint Louis" };
  return {
    title: `${event.title} | Igbo Union of Saint Louis`,
    description: event.description.slice(0, 160),
  };
}

export default async function EventPage({ params }: Props) {
  const event = await getEvent((await params).id);
  if (!event) notFound();

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Link href="/events" className="text-sm font-semibold text-brand-green hover:underline">
        &larr; All events
      </Link>

      <article className="mt-6 flex flex-col gap-8 md:flex-row">
        <div className="shrink-0">
          <EventImage picture={event.image} path={event.image_path} title={event.title} />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-3xl font-bold sm:text-4xl">{event.title}</h1>

          <p className="mt-4 flex items-start gap-2 text-muted">
            <ClockIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{formatRange(event.starts_at, event.ends_at)}</span>
          </p>
          <p className="mt-2 flex items-start gap-2 text-muted">
            <PinIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{event.location}</span>
          </p>

          {event.categories.length > 0 ? (
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Categories">
              {event.categories.map((category) => (
                <li key={category.code}>
                  <Link
                    href={eventsHref({ category: category.code })}
                    className="rounded-md bg-brand-green-soft px-2.5 py-1 text-xs font-semibold text-brand-green hover:underline"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}

          <h2 className="mt-8 text-xl font-bold">About this event</h2>
          <p className="mt-2 whitespace-pre-line text-ink">{event.description}</p>
        </div>
      </article>
    </main>
  );
}
