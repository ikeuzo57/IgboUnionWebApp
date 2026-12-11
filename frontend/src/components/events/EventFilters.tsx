"use client";

import { useRef } from "react";

import type { Category } from "@/api/types";
import { ChevronDownIcon, SearchIcon } from "@/components/icons";
import { PERIODS, type EventsQuery } from "@/lib/events-query";

// A plain GET form: it works without scripts (press Enter to search) and the address
// bar always shows the current filters. Selecting a value applies it straight away.
export function EventFilters({ query, categories }: { query: EventsQuery; categories: Category[] }) {
  // Choosing with the mouse applies at once. Keyboard users move through options without
  // the page reloading, and apply with the button that appears when it is focused.
  const usingKeyboard = useRef(false);
  const periods = PERIODS.filter((p) => !(query.tab === "past" && p.value === "next_3_months"));
  const selectClass =
    "w-full appearance-none rounded-md border border-gray-200 bg-white py-2 pl-3 pr-8 text-sm text-muted";
  return (
    <form
      action="/events"
      method="get"
      role="search"
      aria-label="Filter events"
      className="grid gap-3 sm:grid-cols-[1fr_auto_auto]"
      onPointerDown={() => (usingKeyboard.current = false)}
      onKeyDown={() => (usingKeyboard.current = true)}
      onChange={(event) => {
        if (event.target instanceof HTMLSelectElement && !usingKeyboard.current) {
          event.currentTarget.requestSubmit();
        }
      }}
    >
      {query.tab === "past" ? <input type="hidden" name="tab" value="past" /> : null}

      <div className="relative">
        <label htmlFor="events-q" className="sr-only">
          Search events
        </label>
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-green" />
        <input
          id="events-q"
          name="q"
          type="search"
          maxLength={100}
          defaultValue={query.q}
          placeholder="Search events..."
          className="w-full rounded-md border border-gray-200 py-2 pl-9 pr-3 text-sm"
        />
      </div>

      <div className="relative sm:w-48">
        <label htmlFor="events-category" className="sr-only">
          Category
        </label>
        <select id="events-category" name="category" defaultValue={query.category ?? ""} className={selectClass}>
          <option value="">All Categories</option>
          {categories.map((category) => (
            <option key={category.code} value={category.code}>
              {category.name}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      </div>

      <div className="relative sm:w-40">
        <label htmlFor="events-period" className="sr-only">
          Date
        </label>
        <select id="events-period" name="period" defaultValue={query.period} className={selectClass}>
          {periods.map((period) => (
            <option key={period.value} value={period.value}>
              {period.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      </div>
      <button
        type="submit"
        className="sr-only focus:not-sr-only focus:rounded-md focus:bg-brand-green focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white sm:col-span-3"
      >
        Apply filters
      </button>
    </form>
  );
}
