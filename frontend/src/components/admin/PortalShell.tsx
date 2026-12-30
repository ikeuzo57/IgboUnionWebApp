import Link from "next/link";

import { signOut } from "@/app/(auth)/account/actions";
import { LogoutIcon } from "@/components/icons";
import { roleLabel } from "@/content/admin-roles";
import { visibleSections } from "@/lib/portal";
import { newMessagesFor, signedInFor } from "@/services/portal";

// The portal layout from the approved Admin Dashboard: sections down the side, the page beside
// them. Links are not prefetched, because opening applicant data is recorded in the audit log.
type Props = { permissions: string[]; current: string; title: string; intro?: string; children: React.ReactNode };

export function PortalShell({ permissions, current, title, intro, children }: Props) {
  const newMessages = newMessagesFor(permissions);
  const who = signedInFor(permissions);
  const offices = who?.roles.filter((role) => role !== "MEMBER").map(roleLabel).join(", ");
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 md:flex-row">
      <aside className="md:w-60 md:shrink-0">
        <p className="font-serif text-lg font-bold text-brand-green">Admin Portal</p>
        <nav aria-label="Admin Portal" className="mt-3">
          <ul className="space-y-1">
            {visibleSections(permissions).map((section) => (
              <li key={section.href}>
                <Link
                  href={section.href}
                  prefetch={false}
                  aria-current={section.href === current ? "page" : undefined}
                  className={`block rounded-md px-3 py-2 text-sm font-semibold ${section.href === current ? "bg-brand-green text-white" : "text-muted hover:bg-brand-green-soft"}`}
                >
                  {section.label}
                  {section.href === "/admin/messages" && newMessages ? (
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${section.href === current ? "bg-white text-brand-green" : "bg-brand-gold-soft text-brand-gold-dark"}`}>
                      {newMessages}
                      <span className="sr-only"> new</span>
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p className="mt-4 text-sm">
          <Link href="/account" prefetch={false} className="font-semibold text-brand-green underline">
            Your account
          </Link>
        </p>
        {who ? (
          <p className="mt-4 break-words text-xs text-muted">
            Signed in as <span className="font-semibold text-ink">{who.email ?? "your account"}</span>
            {offices ? ` (${offices})` : null}
          </p>
        ) : null}
        <form action={signOut} className="mt-2">
          <button
            type="submit"
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold text-brand-red hover:bg-brand-red-soft"
          >
            <LogoutIcon className="h-5 w-5 shrink-0" />
            Logout
          </button>
        </form>
      </aside>
      <main className="min-w-0 flex-1">
        <h1 className="font-serif text-3xl font-bold">{title}</h1>
        {intro ? <p className="mt-2 text-muted">{intro}</p> : null}
        <div className="mt-6">{children}</div>
      </main>
    </div>
  );
}

export function NoAccess() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-20 text-center">
      <h1 className="font-serif text-3xl font-bold">You do not have access to this page</h1>
      <p className="mt-3 text-muted">It is for Union officers. Ask the Union&apos;s administrator if you should have access.</p>
      <Link href="/account" prefetch={false} className="mt-6 inline-block font-semibold text-brand-green underline">
        Your account
      </Link>
    </main>
  );
}
