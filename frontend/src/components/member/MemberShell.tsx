import Image from "next/image";
import Link from "next/link";

import { signOut } from "@/app/(auth)/account/actions";
import { CalendarIcon, CheckSquareIcon, CogIcon, HomeIcon, ImageIcon, LogoutIcon, WalletIcon } from "@/components/icons";
import { initialsOf } from "@/lib/member";
import { visibleSections } from "@/lib/portal";

// The member portal's frame, from the approved Signed-in Member Dashboard: logo and the member on
// top, the member's pages down the side, the page beside them. Links are not prefetched, because
// each page asks FastAPI for this member's own figures.
const MENU = [
  { href: "/member", label: "Dashboard", Icon: HomeIcon },
  { href: "/member/dues", label: "Dues & Payments", Icon: WalletIcon },
  { href: "/member/attendance", label: "Attendance", Icon: CheckSquareIcon },
  { href: "/events", label: "Events", Icon: CalendarIcon },
  { href: "/gallery", label: "Gallery", Icon: ImageIcon },
  { href: "/account", label: "Settings", Icon: CogIcon },
] as const;

type Props = { first: string; last: string; permissions: string[]; current: string; children: React.ReactNode };

export function MemberShell({ first, last, permissions, current, children }: Props) {
  const isOfficer = visibleSections(permissions).length > 0;
  const link = "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold";
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-gray-200">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:px-6">
          <Link href="/member" prefetch={false} className="flex shrink-0 items-center gap-2" aria-label="Igbo Union of Saint Louis, member portal home">
            <Image src="/images/branding/logo-emblem.webp" alt="" width={120} height={120} unoptimized className="h-12 w-12" />
            <span className="leading-tight">
              <span className="block text-sm font-extrabold tracking-wide text-brand-green">IGBO UNION</span>
              <span className="block text-[10px] font-semibold tracking-wider text-brand-gold-dark">OF SAINT LOUIS</span>
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-4">
            {isOfficer ? (
              <Link href="/admin" prefetch={false} className="hidden text-sm font-semibold text-brand-green underline sm:inline">
                Admin Portal
              </Link>
            ) : null}
            <p className="flex items-center gap-3 text-right text-sm leading-tight">
              <span>
                <span className="block font-bold">
                  {first} {last}
                </span>
                <span className="block text-xs text-muted">Member</span>
              </span>
              <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-green text-sm font-bold text-white">
                {initialsOf(first, last)}
              </span>
            </p>
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 md:flex-row">
        <aside className="md:w-64 md:shrink-0">
          <nav aria-label="Member portal">
            <ul className="flex gap-1 overflow-x-auto pb-2 md:flex-col md:overflow-visible md:pb-0">
              {MENU.map(({ href, label, Icon }) => (
                <li key={href} className="shrink-0">
                  <Link
                    href={href}
                    prefetch={false}
                    aria-current={href === current ? "page" : undefined}
                    className={`${link} ${href === current ? "bg-brand-green text-white" : "text-ink hover:bg-brand-green-soft"}`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    {label}
                  </Link>
                </li>
              ))}
              <li className="shrink-0 md:mt-4">
                <form action={signOut}>
                  <button type="submit" className={`${link} w-full text-brand-red hover:bg-brand-red-soft`}>
                    <LogoutIcon className="h-5 w-5 shrink-0" />
                    Logout
                  </button>
                </form>
              </li>
            </ul>
          </nav>
          {isOfficer ? (
            <p className="mt-4 text-sm sm:hidden">
              <Link href="/admin" prefetch={false} className="font-semibold text-brand-green underline">
                Admin Portal
              </Link>
            </p>
          ) : null}
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
