import type { Metadata } from "next";
import Link from "next/link";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { SponsorForm } from "@/components/admin/SponsorForm";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Add Sponsor | Igbo Union of Saint Louis" };

export default async function NewSponsorPage() {
  const me = await portalUser("/admin/sponsors/new");
  if (!me.permissions.includes("content.manage")) return <NoAccess />;
  return (
    <PortalShell permissions={me.permissions} current="/admin/sponsors" title="Add Sponsor" intro="It is saved hidden. Publish it to put it on the Home page.">
      <p className="mb-4 text-sm">
        <Link href="/admin/sponsors" prefetch={false} className="font-semibold text-brand-green underline">
          Back to all sponsors
        </Link>
      </p>
      <SponsorForm />
    </PortalShell>
  );
}
