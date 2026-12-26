import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { SponsorState } from "@/components/admin/SponsorState";
import { SPONSOR_NOTICES } from "@/content/admin-sponsors";
import { formatDay } from "@/lib/format";
import { canOpen } from "@/lib/portal";
import { listAdminSponsors } from "@/services/admin-sponsors";
import { portalUser } from "@/services/portal";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Advertising & Sponsors | Igbo Union of Saint Louis" };

const SECTION = "/admin/sponsors";

// A date with no time of day, such as "2027-03-10", must not be moved by a time zone.
const day = (value: string) => formatDay(`${value}T12:00:00Z`);

export default async function AdminSponsorsPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const list = await listAdminSponsors();
  if (!list) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const notice = noticeFor(SPONSOR_NOTICES, (await searchParams).notice);
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Advertising & Sponsors" intro="Businesses and sponsors featured on the Home page.">
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mb-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      {me.permissions.includes("content.manage") ? (
        <div className="flex justify-end">
          <Link href={`${SECTION}/new`} prefetch={false} className="rounded-md bg-brand-green px-4 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark">
            Add Sponsor
          </Link>
        </div>
      ) : null}
      {list.items.length === 0 ? (
        <p className="mt-6 text-muted">No sponsors yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">Name</th>
                <th scope="col" className="hidden px-4 py-3 sm:table-cell">Position</th>
                <th scope="col" className="hidden px-4 py-3 lg:table-cell">Dates</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((sponsor) => (
                <tr key={sponsor.id} className="border-t border-gray-100">
                  <td className="break-words px-4 py-3">{sponsor.name}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">{sponsor.sort_order}</td>
                  <td className="hidden whitespace-nowrap px-4 py-3 lg:table-cell">
                    {sponsor.starts_on || sponsor.ends_on ? `${sponsor.starts_on ? day(sponsor.starts_on) : "Any day"} to ${sponsor.ends_on ? day(sponsor.ends_on) : "no end"}` : "Always"}
                  </td>
                  <td className="px-4 py-3">
                    <SponsorState sponsor={sponsor} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`${SECTION}/${sponsor.id}`} prefetch={false} aria-label={`Open ${sponsor.name}`} className="rounded-md border border-brand-green px-3 py-1 font-semibold text-brand-green hover:bg-brand-green-soft">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PortalShell>
  );
}
