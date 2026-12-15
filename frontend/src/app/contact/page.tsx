import type { Metadata } from "next";

import { ClockIcon, PinIcon } from "@/components/icons";
import { ContactForm } from "@/components/contact/ContactForm";
import { PageBanner } from "@/components/PageBanner";
import { CONTACT_DETAILS, CONTACT_STRAPLINE } from "@/content/contact";

export const metadata: Metadata = {
  title: "Contact Us | Igbo Union of Saint Louis",
  description: "Send a message to the Igbo Union of Saint Louis.",
};

// Only details the owner has confirmed are shown (see content/contact.ts).
const DETAIL_ROWS = [
  { key: "address", label: "Address", icon: PinIcon },
  { key: "email", label: "Email", icon: null },
  { key: "phone", label: "Phone", icon: null },
  { key: "hours", label: "Office Hours", icon: ClockIcon },
] as const;

export default function ContactPage() {
  const rows = DETAIL_ROWS.filter((row) => CONTACT_DETAILS[row.key]);
  return (
    <main>
      <PageBanner title="Contact Us" strapline={CONTACT_STRAPLINE} />

      <div className={`mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 ${rows.length > 0 ? "lg:grid-cols-[18rem_1fr]" : ""}`}>
        {rows.length > 0 ? (
          <section aria-labelledby="touch-heading">
            <h2 id="touch-heading" className="text-2xl font-bold">
              Get In Touch
            </h2>
            <dl className="mt-6 space-y-5">
              {rows.map(({ key, label, icon: Icon }) => (
                <div key={key} className="flex items-start gap-3">
                  {Icon ? <Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-green" /> : <span className="w-5 shrink-0" />}
                  <div>
                    <dt className="font-bold">{label}</dt>
                    <dd className="text-sm text-muted">{CONTACT_DETAILS[key]}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        <section aria-labelledby="send-heading" className={`relative w-full max-w-2xl ${rows.length > 0 ? "" : "mx-auto"}`}>
          <h2 id="send-heading" className="text-2xl font-bold">
            Send Us a Message
          </h2>
          <div className="mt-6">
            <ContactForm />
          </div>
        </section>
      </div>
    </main>
  );
}
