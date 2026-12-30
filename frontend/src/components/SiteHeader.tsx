import Image from "next/image";
import { cookies } from "next/headers";
import Link from "next/link";

import { ChevronDownIcon, SearchIcon } from "@/components/icons";
import { SESSION_COOKIE } from "@/lib/supabase/config";

type Item = { label: string; href?: string; menu?: boolean };

// Pages that do not exist yet are shown but not linked. Each is switched on by the task
// that builds it.
const NAV: Item[] = [
  { label: "Home", href: "/" },
  { label: "About Us", href: "/about", menu: true },
  { label: "Programs & Events", href: "/events" },
  { label: "Gallery", href: "/gallery" },
  { label: "Membership", href: "/membership" },
  { label: "Contact", href: "/contact" },
];

// Anyone holding a session cookie is treated as signed in, so the Login button gives way to a link
// to their account, and the Membership and Join Us links, which are for people who are not yet members, are left out. This is only about what to show: it grants nothing, and /account checks the
// session for real. A stale cookie therefore costs nothing worse than an extra sign-in step.
async function hasSession(): Promise<boolean> {
  const store = await cookies();
  return store.getAll().some(({ name }) => SESSION_COOKIE.test(name));
}

export async function SiteHeader({ current }: { current?: string }) {
  const signedIn = await hasSession();
  return (
    <header className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Igbo Union of Saint Louis, home">
          {/* Served as is: the file is already cropped and small, so no image optimizer is needed. */}
          <Image src="/images/branding/logo-emblem.webp" alt="" width={120} height={120} unoptimized className="h-14 w-14" />
          <span className="leading-tight">
            <span className="block text-sm font-extrabold tracking-wide text-brand-green">IGBO UNION</span>
            <span className="block text-[10px] font-semibold tracking-wider text-brand-gold-dark">OF SAINT LOUIS</span>
          </span>
        </Link>

        <nav aria-label="Main" className="hidden flex-1 lg:block">
          <ul className="flex items-center justify-center gap-6 text-sm font-semibold">
            {NAV.filter((item) => !(signedIn && item.label === "Membership")).map((item) => (
              <li key={item.label}>
                {item.href ? (
                  <Link
                    href={item.href}
                    aria-current={item.label === current ? "page" : undefined}
                    className={`inline-block border-b-2 pb-1 ${
                      item.label === current
                        ? "border-brand-green text-brand-green"
                        : "border-transparent text-ink hover:text-brand-green"
                    }`}
                  >
                    {item.label}
                    {item.menu ? <ChevronDownIcon className="ml-1 inline h-3 w-3" /> : null}
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1 pb-1 text-ink">
                    {item.label}
                    {item.menu ? <ChevronDownIcon className="h-3 w-3" /> : null}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <span aria-hidden="true" className="hidden text-ink sm:block">
            <SearchIcon />
          </span>
          <Link
            href={signedIn ? "/account" : "/login"}
            prefetch={false}
            className="hidden rounded-md border-2 border-brand-green px-5 py-1.5 text-sm font-semibold text-brand-green hover:bg-brand-green-soft sm:inline-block"
          >
            {signedIn ? "My Account" : "Login"}
          </Link>
          {signedIn ? null : (
            <Link
              href="/join"
              className="rounded-md bg-brand-red px-5 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              Join Us
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
