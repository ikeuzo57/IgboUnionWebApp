import { ArrowRightIcon, GlobeIcon, HeartHandIcon, MegaphoneIcon, StarIcon } from "@/components/icons";

const BENEFITS = [
  { label: "Wide Community Reach", icon: GlobeIcon },
  { label: "Support a Good Cause", icon: HeartHandIcon },
  { label: "Flexible Ad Packages", icon: MegaphoneIcon },
  { label: "Featured Placement", icon: StarIcon },
];

export function PartnerBand() {
  return (
    <section aria-labelledby="partner-heading" className="bg-brand-green-dark text-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:items-center">
        <div>
          <h2 id="partner-heading" className="font-serif text-3xl font-bold">
            Partner With Us
          </h2>
          <p className="mt-3 max-w-lg">
            Your business can make a difference. Advertise on our platform and reach a vibrant, engaged community while
            supporting our mission.
          </p>
          {/* Active when the Sponsors page is built. */}
          <span className="mt-5 inline-flex items-center gap-2 rounded-md bg-brand-gold px-6 py-2.5 font-semibold text-brand-green-dark">
            Advertise Your Business <ArrowRightIcon className="h-4 w-4" />
          </span>
        </div>
        <ul className="grid grid-cols-2 gap-6 text-center text-sm font-semibold sm:grid-cols-4">
          {BENEFITS.map(({ label, icon: Icon }) => (
            <li key={label}>
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-brand-gold text-brand-gold">
                <Icon className="h-7 w-7" />
              </span>
              <span className="mt-3 block">{label}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
