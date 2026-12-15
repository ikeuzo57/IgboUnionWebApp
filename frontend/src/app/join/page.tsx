import type { Metadata } from "next";

import { NewMembershipForm } from "@/components/join/NewMembershipForm";
import { PageBanner } from "@/components/PageBanner";
import { AGE_NOTE, JOIN_STRAPLINE } from "@/content/join";

export const metadata: Metadata = {
  title: "Join the Union | Igbo Union of Saint Louis",
  description: "Apply for membership of the Igbo Union of Saint Louis.",
};

export default function JoinPage() {
  return (
    <main>
      <PageBanner title="Join the Igbo Union" strapline={JOIN_STRAPLINE} />

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <section aria-labelledby="apply-heading" className="relative mx-auto w-full max-w-2xl">
          <h2 id="apply-heading" className="text-2xl font-bold">
            Membership Application
          </h2>
          <p className="mt-2 text-muted">{AGE_NOTE}</p>
          <div className="mt-6">
            <NewMembershipForm />
          </div>
        </section>
      </div>
    </main>
  );
}
