import type { Metadata } from "next";

import { PageBanner } from "@/components/PageBanner";
import { BENEFITS, JOIN, MEMBERSHIP_QUOTE, MEMBERSHIP_STRAPLINE } from "@/content/membership";

export const metadata: Metadata = {
  title: "Membership | Igbo Union of Saint Louis",
  description: "The benefits and types of membership in the Igbo Union of Saint Louis.",
};

// This page collects no applications or payments. The Join button stays inactive until the
// application flow (MEM-002) exists.
export default function MembershipPage() {
  return (
    <main>
      <PageBanner title="Membership" strapline={MEMBERSHIP_STRAPLINE} />

      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:gap-16">
        <section aria-labelledby="benefits-heading">
          <h2 id="benefits-heading" className="text-2xl font-bold">
            Membership Benefits
          </h2>
          <ul className="mt-6 space-y-4">
            {BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-center gap-3 text-muted">
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand-green" />
                {benefit}
              </li>
            ))}
          </ul>
          <figure className="mt-10 rounded-xl bg-brand-gold/10 p-6 text-center">
            <blockquote className="font-serif text-lg italic">&ldquo;{MEMBERSHIP_QUOTE}&rdquo;</blockquote>
          </figure>
        </section>

        <section aria-labelledby="join-heading">
          <h2 id="join-heading" className="text-2xl font-bold">
            {JOIN.title}
          </h2>
          <p className="mt-6 text-muted">{JOIN.text}</p>
          <button
            type="button"
            disabled
            className="mt-6 w-full rounded-lg bg-brand-green px-6 py-3 font-semibold text-white opacity-60"
          >
            Join Now
          </button>
        </section>
      </div>
    </main>
  );
}
