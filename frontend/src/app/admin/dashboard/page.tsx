import type { Metadata } from "next";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { DashboardCards } from "@/components/dashboard/DashboardCards";
import { BestMeetings, DuesRing, GrowthChart } from "@/components/dashboard/DashboardCharts";
import { GalleryHighlights, RecentActivities, UpcomingEvents } from "@/components/dashboard/DashboardLists";
import { RangeBar } from "@/components/dashboard/RangeBar";
import { ROLE_LABELS } from "@/content/auth";
import { BAD_RANGE, INTRO, TITLE, UNAVAILABLE } from "@/content/admin-dashboard";
import { rangeFrom, rangeRefused } from "@/lib/dashboard";
import { canOpen } from "@/lib/portal";
import { getDashboard, latestAlbums } from "@/services/admin-dashboard";
import { nextEvents } from "@/services/member";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Executive Dashboard | Igbo Union of Saint Louis" };

type Props = { searchParams: Promise<{ range?: string; from?: string; to?: string }> };

export default async function DashboardPage({ searchParams }: Props) {
  const me = await portalUser("/admin/dashboard");
  if (!canOpen(me.permissions, "/admin/dashboard")) return <NoAccess />;
  const query = await searchParams;
  const range = rangeFrom(query);
  const [data, albums, events] = await Promise.all([
    getDashboard(range).catch(() => null),
    latestAlbums(4),
    nextEvents(3).catch(() => ({ items: [], total: 0 })),
  ]);
  // The signed-in officer's own roles (the member role is not an office).
  const roles = me.roles.filter((role) => role !== "MEMBER").map((role) => ROLE_LABELS[role] ?? role);
  return (
    <PortalShell permissions={me.permissions} current="/admin/dashboard" title={TITLE} intro={INTRO}>
      <p className="-mt-3 mb-4 text-sm text-muted">
        {me.email ?? "Signed in"} · {roles.join(", ")}
      </p>
      {rangeRefused(query, range) ? (
        <p role="status" className="mb-4 rounded-md bg-brand-gold-soft p-3 text-sm">
          {BAD_RANGE}
        </p>
      ) : null}
      <RangeBar range={range} />
      {data ? (
        <div className="mt-6 space-y-6">
          <DashboardCards data={data} />
          <div className="grid gap-6 xl:grid-cols-3">
            <GrowthChart growth={data.growth} />
            <DuesRing dues={data.dues} />
            <BestMeetings meetings={data.best_meetings} />
          </div>
          <div className="grid gap-6 xl:grid-cols-3">
            <RecentActivities activities={data.activities} />
            <GalleryHighlights albums={albums} />
            <UpcomingEvents events={events.items} />
          </div>
        </div>
      ) : (
        <p role="alert" className="mt-6 rounded-xl bg-brand-red-soft p-6 text-brand-red">
          {UNAVAILABLE}
        </p>
      )}
    </PortalShell>
  );
}
