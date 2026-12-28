import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { RoleChanges, personName } from "@/components/admin/RoleChanges";
import { ROLE_NOTICES, roleLabel } from "@/content/admin-roles";
import { noticeFor } from "@/lib/notices";
import { canOpen } from "@/lib/portal";
import { listChanges, listRoles } from "@/services/admin-roles";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "User Roles | Igbo Union of Saint Louis" };

const SECTION = "/admin/roles";

export default async function AdminRolesPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const [roles, pending] = await Promise.all([listRoles(), listChanges(false, 1)]);
  if (!roles || !pending) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const notice = noticeFor(ROLE_NOTICES, (await searchParams).notice);
  const canAsk = me.permissions.includes("roles.manage");
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="User Roles" intro="Who holds which office. Every change is asked for by one person and confirmed by another before it takes effect.">
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mb-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {canAsk ? (
          <Link href={`${SECTION}/new`} prefetch={false} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
            Ask for a Change
          </Link>
        ) : null}
        <Link href={`${SECTION}/history`} prefetch={false} className="font-semibold text-brand-green underline">
          History of changes
        </Link>
      </div>
      <section aria-labelledby="waiting" className="mt-6">
        <h2 id="waiting" className="font-bold">
          Waiting for confirmation ({pending.total})
        </h2>
        <RoleChanges changes={pending.items} empty="Nothing is waiting." />
        {pending.total > pending.items.length ? <p className="mt-2 text-sm text-muted">Showing the newest {pending.items.length}.</p> : null}
      </section>
      <section aria-labelledby="offices" className="mt-8">
        <h2 id="offices" className="font-bold">
          Offices and who holds them
        </h2>
        <div className="mt-2 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">Office</th>
                <th scope="col" className="hidden px-4 py-3 md:table-cell">What it allows</th>
                <th scope="col" className="px-4 py-3">Held by</th>
              </tr>
            </thead>
            <tbody>
              {roles.items
                .filter((office) => office.managed)
                .map((office) => (
                  <tr key={office.name} className="border-t border-gray-100 align-top">
                    <td className="px-4 py-3 font-semibold">{roleLabel(office.name)}</td>
                    <td className="hidden break-words px-4 py-3 md:table-cell">
                      {office.description}
                      <span className="block text-xs text-muted">{office.permissions.length === 0 ? "No permissions" : office.permissions.join(", ")}</span>
                    </td>
                    <td className="break-words px-4 py-3">{office.holders.length === 0 ? <span className="text-muted">Nobody</span> : office.holders.map((holder) => personName(holder)).join(", ")}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </PortalShell>
  );
}
