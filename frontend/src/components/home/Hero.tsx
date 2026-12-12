import Image from "next/image";
import Link from "next/link";

import { ArrowRightIcon, CalendarIcon } from "@/components/icons";

const KEYWORDS = ["Heritage", "People", "Community", "Education", "Leadership"];

export function Hero() {
  return (
    <section aria-labelledby="home-heading" className="relative isolate bg-white">
      <div className="flex flex-col lg:block lg:min-h-[34rem]">
        {/* One image for every width: a banner under the text on phones, the backdrop from lg up. */}
        <Image
          src="/images/hero/hero.webp"
          alt=""
          width={1800}
          height={720}
          priority
          unoptimized
          className="order-last h-56 w-full object-cover object-[80%_center] sm:h-72 lg:absolute lg:inset-0 lg:-z-10 lg:h-full lg:object-[75%_center]"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-white/95 via-white/55 to-transparent lg:block" />

        <div className="mx-auto w-full max-w-7xl px-4 pb-8 pt-10 sm:px-6 lg:pb-24 lg:pt-16">
          <p className="text-sm font-bold tracking-[0.2em] text-brand-green">
            UNITY <span className="text-brand-gold">•</span> CULTURE <span className="text-brand-gold">•</span> COMMUNITY{" "}
            <span className="text-brand-gold">•</span> GROWTH
          </p>
          <h1 id="home-heading" className="mt-6 max-w-2xl font-serif text-5xl font-bold leading-tight sm:text-6xl">
            A Stronger <span className="block text-brand-green">Community</span> Together
          </h1>
          <p className="mt-6 max-w-md text-lg">
            Preserving our heritage, empowering our people, and building a brighter future for generations.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            {/* Membership application pages come with the MEM tasks. */}
            <span className="inline-flex items-center gap-2 rounded-md bg-brand-green px-7 py-3 font-semibold text-white">
              Become a Member <ArrowRightIcon className="h-4 w-4" />
            </span>
            <Link
              href="/events"
              className="inline-flex items-center gap-2 rounded-md border border-gray-200 bg-white px-7 py-3 font-semibold text-brand-green shadow-sm hover:bg-brand-green-soft"
            >
              <CalendarIcon className="h-5 w-5 text-brand-red" /> View Upcoming Events
            </Link>
          </div>
          <p className="mt-8 font-serif text-xl italic text-brand-green-dark lg:hidden">&ldquo;Onye aghala nwanne ya&rdquo;</p>
        </div>

        {/* Kept above the figure's head: stacked keywords would run over the photo. */}
        <div className="absolute right-6 top-10 hidden text-right lg:block xl:right-10">
          <p className="font-serif text-2xl italic leading-snug text-ink">
            &ldquo;Onye aghala
            <span className="block">nwanne ya&rdquo;</span>
          </p>
          <ul className="mt-3 flex justify-end gap-4 border-t-2 border-brand-gold pt-3 text-xs font-bold uppercase tracking-wide text-ink">
            {KEYWORDS.map((word) => (
              <li key={word}>{word}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
