import type { Metadata } from "next";
import Link from "next/link";

import { EventForm } from "@/components/admin/EventForm";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { getEventCategories } from "@/services/admin-events";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Add Event | Igbo Union of Saint Louis" };

export default async function NewEventPage() {
  const me = await portalUser("/admin/events/new");
  if (!me.permissions.includes("content.manage")) return <NoAccess />;
  const categories = await getEventCategories();
  return (
    <PortalShell permissions={me.permissions} current="/admin/events" title="Add Event" intro="It is saved as a draft, which the public cannot see. Add its picture once the draft is saved.">
      <p className="mb-4 text-sm">
        <Link href="/admin/events" prefetch={false} className="font-semibold text-brand-green underline">
          Back to all events
        </Link>
      </p>
      <EventForm categories={categories} />
    </PortalShell>
  );
}
