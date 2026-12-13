import Image from "next/image";
import Link from "next/link";

const QUICK_LINKS = ["Home", "About Us", "Programs & Events", "Gallery", "Newsletters", "Membership", "Contact"];
const RESOURCES = ["Member Directory", "Event Calendar", "Documents", "FAQs", "Privacy Policy", "Terms of Service"];

// Wording is read from the approved prototype, whose small text is blurry; the owner
// confirms the final copy.
export function SiteFooter({ flush = false }: { flush?: boolean }) {
  return (
    <footer className={`${flush ? "" : "mt-16"} bg-brand-green-dark text-white`}>
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.6fr]">
        <div>
          <div className="flex items-center gap-3">
            {/* The logo has a white background, so it sits on a white tile on the dark footer. */}
            <span className="rounded-xl bg-white p-1">
              <Image src="/images/branding/logo-emblem.webp" alt="" width={120} height={120} unoptimized className="h-14 w-14" />
            </span>
            <p className="text-lg font-extrabold tracking-wide">
              IGBO UNION <span className="block text-xs text-brand-gold">OF SAINT LOUIS</span>
            </p>
          </div>
          <p className="mt-3 max-w-xs text-sm text-white/85">
            A united community preserving Igbo heritage and building a stronger future for generations.
          </p>
        </div>

        <nav aria-label="Quick links">
          <h2 className="text-sm font-bold">Quick Links</h2>
          <ul className="mt-3 space-y-1.5 text-sm text-white/85">
            {QUICK_LINKS.map((label) => (
              <li key={label}>
                {label === "Home" ? (
                  <Link href="/" className="hover:underline">
                    {label}
                  </Link>
                ) : label === "About Us" ? (
                  <Link href="/about" className="hover:underline">
                    {label}
                  </Link>
                ) : label === "Gallery" ? (
                  <Link href="/gallery" className="hover:underline">
                    {label}
                  </Link>
                ) : label === "Programs & Events" ? (
                  <Link href="/events" className="hover:underline">
                    {label}
                  </Link>
                ) : (
                  <span>{label}</span>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Resources">
          <h2 className="text-sm font-bold">Resources</h2>
          <ul className="mt-3 space-y-1.5 text-sm text-white/85">
            {RESOURCES.map((label) => (
              <li key={label}>
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className="text-sm font-bold">Subscribe to Newsletter</h2>
          {/* Shown as designed; subscriptions are built in a later task. */}
          <div className="mt-3 flex">
            <span className="flex-1 rounded-l-md bg-white px-3 py-2 text-sm text-gray-400">Enter your email</span>
            <span className="rounded-r-md bg-brand-green px-4 py-2 text-sm font-semibold">Subscribe</span>
          </div>
        </div>
      </div>

      <div className="border-t border-white/15">
        <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4 text-xs text-white/80 sm:flex-row sm:justify-between sm:px-6">
          <p>&copy; 2026 Igbo Union of Saint Louis. All rights reserved.</p>
          <p>Our Roots. A Stronger Tomorrow.</p>
        </div>
      </div>
    </footer>
  );
}
