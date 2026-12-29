import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { SponsorForm } from "@/components/admin/SponsorForm";
import { SponsorPicture } from "@/components/admin/SponsorPicture";
import { SponsorState } from "@/components/admin/SponsorState";
import { SPONSOR_NOTICES } from "@/content/admin-sponsors";
import { mediaUrl } from "@/lib/media";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { getAdminSponsor } from "@/services/admin-sponsors";
import { listImages } from "@/services/admin-images";
import { portalUser } from "@/services/portal";

import { hideSponsor, publishSponsor } from "../actions";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Sponsor | Igbo Union of Saint Louis" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

export default async function AdminSponsorPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const me = await portalUser(`/admin/sponsors/${id}`);
  if (!canOpen(me.permissions, "/admin/sponsors")) return <NoAccess />;
  const sponsor = await getAdminSponsor(id);
  if (!sponsor) notFound();
  const library = sponsor.can_manage ? await listImages("sponsor", 1) : null;
  const notice = noticeFor(SPONSOR_NOTICES, (await searchParams).notice);
  const publishing = !sponsor.is_published;
  return (
    <PortalShell permissions={me.permissions} current="/admin/sponsors" title={sponsor.name}>
      <p className="text-sm">
        <Link href="/admin/sponsors" prefetch={false} className="font-semibold text-brand-green underline">
          Back to all sponsors
        </Link>
      </p>
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mt-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      <p className="mt-4 text-sm">
        <SponsorState sponsor={sponsor} />
      </p>
      {sponsor.can_manage ? (
        <form action={publishing ? publishSponsor : hideSponsor} className="mt-4">
          <input type="hidden" name="id" value={sponsor.id} />
          <input type="hidden" name="version" value={sponsor.version} />
          <button
            type="submit"
            className={`rounded-md px-4 py-2 text-sm font-semibold ${publishing ? "bg-brand-green text-white hover:bg-brand-green-dark" : "border border-brand-red text-brand-red hover:bg-brand-red-soft"}`}
          >
            {publishing ? "Publish Sponsor" : "Hide Sponsor"}
          </button>
          {publishing ? <p className="mt-1 text-xs text-muted">Save any changes first: this publishes what is saved.</p> : null}
        </form>
      ) : null}
      <div className="mt-4">
        {sponsor.can_manage ? (
          // The key remounts the form after a save, so it shows what is now stored.
          <SponsorForm
            key={sponsor.version}
            sponsor={{
              id: sponsor.id,
              version: sponsor.version,
              name: sponsor.name,
              tagline: sponsor.tagline ?? "",
              website_url: sponsor.website_url ?? "",
              sort_order: String(sponsor.sort_order),
              starts_on: sponsor.starts_on ?? "",
              ends_on: sponsor.ends_on ?? "",
            }}
          />
        ) : (
          <div className="rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
            <p className="text-muted">{sponsor.tagline}</p>
            <p className="mt-2 break-all text-muted">{sponsor.website_url}</p>
          </div>
        )}
      </div>
      <SponsorPicture sponsor={sponsor} legacyUrl={sponsor.logo_path ? mediaUrl(sponsor.logo_path) : null} library={library?.items ?? []} />
    </PortalShell>
  );
}
