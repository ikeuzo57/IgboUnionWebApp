import Link from "next/link";

import type { Category } from "@/api/types";
import { LeafIcon } from "@/components/icons";
import { eventsHref, type Tab } from "@/lib/events-query";

export function EventsSidebar({
  categories,
  active,
  tab,
}: {
  categories: Category[];
  active: string | null;
  tab: Tab;
}) {
  return (
    <aside className="space-y-8">
      <section aria-labelledby="host-heading" className="rounded-xl bg-brand-green-dark p-6 text-white">
        <h2 id="host-heading" className="text-xl font-bold">
          Host an Event
        </h2>
        <p className="mt-2 text-sm text-white/90">Partner with us to host a meaningful event</p>
        {/* The contact page is built in a later task. */}
        <span
          className="mt-4 block rounded-md bg-white px-4 py-2 text-center text-sm font-semibold text-brand-green"
        >
          Contact Us
        </span>
      </section>

      <nav aria-labelledby="categories-heading">
        <h2 id="categories-heading" className="text-xl font-bold">
          Event Categories
        </h2>
        <ul className="mt-4 space-y-3">
          {categories.map((category) => (
            <li key={category.code}>
              <Link
                href={eventsHref({ category: category.code, tab: tab === "past" ? "past" : "upcoming" })}
                aria-current={category.code === active ? "true" : undefined}
                className={`flex items-center gap-3 text-sm hover:text-brand-green ${
                  category.code === active ? "font-bold text-brand-green" : "text-muted"
                }`}
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-green-soft text-brand-green">
                  <LeafIcon className="h-4 w-4" />
                </span>
                {category.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}
