import Link from "next/link";

import { eventsHref, PAGE_SIZE, type EventsQuery } from "@/lib/events-query";

export function Pagination({ query, total }: { query: EventsQuery; total: number }) {
  const pages = Math.ceil(total / PAGE_SIZE);
  if (pages <= 1) return null;
  const link = "rounded-md border-2 border-brand-green/60 px-4 py-1.5 text-sm font-semibold text-brand-green hover:bg-brand-green-soft";
  return (
    <nav aria-label="Pagination" className="mt-8 flex items-center justify-between">
      {query.page > 1 ? (
        <Link href={eventsHref({ page: query.page - 1 }, query)} rel="prev" className={link}>
          Previous
        </Link>
      ) : (
        <span />
      )}
      <p className="text-sm text-muted">
        Page {query.page} of {pages}
      </p>
      {query.page < pages ? (
        <Link href={eventsHref({ page: query.page + 1 }, query)} rel="next" className={link}>
          Next
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
