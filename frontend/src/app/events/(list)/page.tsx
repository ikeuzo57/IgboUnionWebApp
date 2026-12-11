import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { EventCard } from "@/components/events/EventCard";
import { EventFilters } from "@/components/events/EventFilters";
import { EventsSidebar } from "@/components/events/EventsSidebar";
import { Pagination } from "@/components/events/Pagination";
import { LeafIcon } from "@/components/icons";
import { eventsHref, parseEventsQuery, type Tab } from "@/lib/events-query";
import { listCategories, listEvents } from "@/services/events";

export const metadata: Metadata = { title: "Programs & Events | Igbo Union of Saint Louis" };

const TAB_LABELS: Record<Tab, string> = {
  upcoming: "Upcoming Events",
  past: "Past Events",
  categories: "Event Categories",
};

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseEventsQuery(await searchParams);
  const [categories, page] = await Promise.all([
    listCategories(),
    query.tab === "categories" ? null : listEvents(query),
  ]);
  // A page number past the end (an old link, or events removed) goes back to the first page.
  if (page && page.items.length === 0 && page.total > 0) redirect(eventsHref({ ...query, page: 1 }));
  const filtered = query.q !== "" || query.category !== null || query.period !== "all";

  return (
    <main>
      <section className="bg-gradient-to-r from-brand-green-dark via-brand-green to-brand-gold-dark text-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
          <h1 className="font-serif text-4xl font-bold sm:text-5xl">Programs &amp; Events</h1>
          <p className="mt-4 max-w-md text-lg font-semibold">
            Engaging our community through culture, education, service and celebration.
          </p>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_320px]">
        <div>
          <nav aria-label="Event views" className="border-b border-gray-200">
            <ul className="flex gap-6 whitespace-nowrap text-sm font-semibold sm:gap-8">
              {(Object.keys(TAB_LABELS) as Tab[]).map((tab) => (
                <li key={tab}>
                  <Link
                    href={eventsHref({ tab })}
                    aria-current={tab === query.tab ? "page" : undefined}
                    className={`inline-block border-b-2 pb-3 ${
                      tab === query.tab
                        ? "border-brand-green text-brand-green"
                        : "border-transparent text-muted hover:text-brand-green"
                    }`}
                  >
                    {TAB_LABELS[tab]}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {query.tab === "categories" ? (
            <ul aria-label="All event categories" className="mt-8 grid gap-4 sm:grid-cols-2">
              {categories.map((category) => (
                <li key={category.code}>
                  <Link
                    href={eventsHref({ category: category.code })}
                    className="flex items-center gap-3 rounded-xl border border-gray-200 p-4 font-semibold hover:border-brand-green hover:text-brand-green"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-green-soft text-brand-green">
                      <LeafIcon className="h-5 w-5" />
                    </span>
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <div className="mt-6">
                <EventFilters query={query} categories={categories} />
              </div>

              {page && page.items.length > 0 ? (
                <>
                  <ul className="mt-8 space-y-10" aria-label={TAB_LABELS[query.tab]}>
                    {page.items.map((event, index) => (
                      <EventCard key={event.id} event={event} position={index} />
                    ))}
                  </ul>
                  <Pagination query={query} total={page.total} />
                </>
              ) : (
                <div className="mt-12 rounded-xl border border-dashed border-gray-300 p-10 text-center">
                  <h2 className="text-lg font-bold">
                    {filtered
                      ? "No events match your search"
                      : query.tab === "past"
                        ? "No past events yet"
                        : "No upcoming events right now"}
                  </h2>
                  <p className="mt-2 text-sm text-muted">
                    {filtered ? "Try a different search or clear the filters." : "Please check back soon."}
                  </p>
                  {filtered ? (
                    <Link
                      href={eventsHref({ tab: query.tab })}
                      className="mt-4 inline-block rounded-md border-2 border-brand-green/60 px-5 py-1.5 text-sm font-semibold text-brand-green hover:bg-brand-green-soft"
                    >
                      Clear filters
                    </Link>
                  ) : null}
                </div>
              )}
            </>
          )}
        </div>

        <EventsSidebar categories={categories} active={query.category} tab={query.tab} />
      </div>
    </main>
  );
}
