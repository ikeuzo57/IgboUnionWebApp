import type { Metadata } from "next";
import Link from "next/link";

import { AlbumForm } from "@/components/admin/AlbumForm";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { canOpen } from "@/lib/portal";
import { listEventChoices } from "@/services/admin-gallery";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Add an album | Igbo Union of Saint Louis" };

const SECTION = "/admin/gallery";

export default async function NewAlbumPage() {
  const me = await portalUser(`${SECTION}/new`);
  if (!canOpen(me.permissions, SECTION) || !me.permissions.includes("content.manage")) return <NoAccess />;
  const events = await listEventChoices();
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Add an album" intro="The album starts as a draft. Add photos on the next page, then publish it.">
      <p className="mb-4 text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to Gallery Management
        </Link>
      </p>
      <AlbumForm events={events?.items ?? []} />
    </PortalShell>
  );
}
