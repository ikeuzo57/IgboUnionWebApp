import type { Metadata } from "next";
import Link from "next/link";

import { MeetingForm } from "@/components/admin/MeetingForm";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { canOpen } from "@/lib/portal";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Add a meeting | Igbo Union of Saint Louis" };

const SECTION = "/admin/attendance";

export default async function NewMeetingPage() {
  const me = await portalUser(`${SECTION}/new`);
  if (!canOpen(me.permissions, SECTION) || !me.permissions.includes("attendance.manage")) return <NoAccess />;
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Add a meeting" intro="A meeting already held can be added too: its register is taken afterwards.">
      <p className="mb-4 text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to attendance
        </Link>
      </p>
      <MeetingForm />
    </PortalShell>
  );
}
