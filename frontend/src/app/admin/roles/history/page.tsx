import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { RoleChanges } from "@/components/admin/RoleChanges";
import { PAGE_SIZE, canOpen, pageFrom } from "@/lib/portal";
import { listChanges } from "@/services/admin-roles";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Role changes | Igbo Union of Saint Louis" };

const SECTION = "/admin/roles";

export default async function RoleHistoryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = pageFrom((await searchParams).page);
  const me = await portalUser(`${SECTION}/history`);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const changes = await listChanges(true, page);
  if (!changes) redirect(`/login?next=${encodeURIComponent(`${SECTION}/history`)}`);
  const last = Math.max(1, Math.ceil(changes.total / PAGE_SIZE));
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="History of role changes" intro="Every request that has been decided, taken back or has lapsed.">
      <p className="mb-4 text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to user roles
        </Link>
      </p>
      <RoleChanges changes={changes.items} empty="Nothing has been decided yet." />
      <nav aria-label="Pages" className="mt-4 flex items-center gap-4 text-sm">
        {page > 1 ? (
          <Link href={`${SECTION}/history?page=${page - 1}`} prefetch={false} className="font-semibold text-brand-green underline">
            Newer
          </Link>
        ) : null}
        <span>
          Page {page} of {last}
        </span>
        {page < last ? (
          <Link href={`${SECTION}/history?page=${page + 1}`} prefetch={false} className="font-semibold text-brand-green underline">
            Older
          </Link>
        ) : null}
      </nav>
    </PortalShell>
  );
}
