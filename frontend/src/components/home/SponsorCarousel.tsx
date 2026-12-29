"use client";

import { useRef } from "react";

import type { Sponsor } from "@/api/types";
import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { ResponsiveImage, type ImageSize } from "@/components/media/ResponsiveImage";

const TINTS = ["bg-brand-green-soft", "bg-brand-gold-soft", "bg-brand-red-soft"];

// Only an ordinary secure web address becomes a link; the API refuses anything else.
const linkable = (address: string | null): address is string => address !== null && address.startsWith("https://");

// The businesses officers have chosen. With none (or if they could not be loaded) the whole
// section is left out rather than shown empty.
// A sponsor with the address of its logo, worked out on the server where the storage address is known.
export type FeaturedSponsor = Sponsor & { logoUrl?: string | null; logoSizes?: ImageSize[] };

export function SponsorCarousel({ sponsors }: { sponsors: FeaturedSponsor[] | null }) {
  const track = useRef<HTMLUListElement>(null);
  if (!sponsors || sponsors.length === 0) return null;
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
        {/* Active when the sponsor enquiry page is built. */}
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
          {sponsors.map((sponsor, index) => (
            <li key={`${sponsor.name}-${index}`} className="w-56 shrink-0 snap-start text-center">
              <div aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-green text-lg font-bold text-white">
                {Array.from(sponsor.name)[0]?.toUpperCase()}
              </div>
              <p className="mt-2 font-semibold">
                {linkable(sponsor.website_url) ? (
                  <a href={sponsor.website_url} target="_blank" rel="noopener noreferrer sponsored" className="hover:text-brand-green hover:underline">
                    {sponsor.name}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : (
                  sponsor.name
                )}
              </p>
              {sponsor.tagline ? <p className="text-xs text-muted">{sponsor.tagline}</p> : null}
              {sponsor.logo && sponsor.logoSizes && sponsor.logoSizes.length > 0 ? (
                // A logo from the image library: every size is offered and the whole logo is shown.
                <div className="mt-3 h-24 rounded-lg border border-gray-200 bg-white p-2">
                  <ResponsiveImage fill fit="contain" sizes={sponsor.logoSizes} alt={sponsor.logo.alt_text ?? `${sponsor.name} logo`} decorative={sponsor.logo.decorative} displayWidths="224px" />
                </div>
              ) : sponsor.logoUrl ? (
                <div className="mt-3 flex h-24 items-center justify-center rounded-lg border border-gray-200 bg-white p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- already sized by the API */}
                  <img src={sponsor.logoUrl} alt={`${sponsor.name} logo`} loading="lazy" className="max-h-full max-w-full object-contain" />
                </div>
              ) : (
                <div aria-hidden="true" className={`mt-3 h-24 rounded-lg ${TINTS[index % TINTS.length]}`} />
              )}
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
