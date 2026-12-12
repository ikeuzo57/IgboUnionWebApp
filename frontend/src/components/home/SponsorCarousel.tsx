"use client";

import { useRef } from "react";

import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";

// PLACEHOLDER content until PUB-008 (Sponsors) supplies real sponsors from the database.
// The names are deliberately generic so nobody mistakes them for real businesses.
const PLACEHOLDERS = [1, 2, 3, 4, 5, 6].map((n) => ({
  name: `Sample Business ${n}`,
  tagline: "Placeholder tagline",
  tint: ["bg-brand-green-soft", "bg-brand-gold-soft", "bg-brand-red-soft"][n % 3],
}));

export function SponsorCarousel() {
  const track = useRef<HTMLUListElement>(null);
  const scroll = (direction: 1 | -1) => {
    const el = track.current;
    if (el) el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: "smooth" });
  };

  return (
    <section aria-labelledby="sponsors-heading">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 id="sponsors-heading" className="flex items-center gap-4 font-serif text-3xl font-bold">
            Support Our Community <span aria-hidden="true" className="hidden h-0.5 w-10 bg-brand-gold sm:block" />
          </h2>
          <p className="mt-1">Featured Businesses &amp; Sponsors</p>
        </div>
        {/* Active when the Sponsors page is built. */}
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-brand-green">
          Become a Sponsor <ArrowRightIcon className="h-4 w-4" />
        </span>
      </div>

      <div className="relative mt-6">
        <button
          type="button"
          onClick={() => scroll(-1)}
          aria-label="Previous sponsors"
          className="absolute -left-3 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-white p-2 shadow hover:bg-brand-green-soft md:block"
        >
          <ChevronLeftIcon />
        </button>
        <ul ref={track} className="flex snap-x snap-mandatory gap-6 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none]">
          {PLACEHOLDERS.map((sponsor) => (
            <li key={sponsor.name} className="w-56 shrink-0 snap-start text-center">
              <div aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-green text-lg font-bold text-white">
                {sponsor.name.slice(-1)}
              </div>
              <p className="mt-2 font-semibold">{sponsor.name}</p>
              <p className="text-xs text-muted">{sponsor.tagline}</p>
              <div aria-hidden="true" className={`mt-3 h-24 rounded-lg ${sponsor.tint}`} />
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => scroll(1)}
          aria-label="Next sponsors"
          className="absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-white p-2 shadow hover:bg-brand-green-soft md:block"
        >
          <ChevronRightIcon />
        </button>
      </div>
    </section>
  );
}
