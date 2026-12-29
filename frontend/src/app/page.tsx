import { JoinCard } from "@/components/home/JoinCard";
import { Hero } from "@/components/home/Hero";
import { PartnerBand } from "@/components/home/PartnerBand";
import { SponsorCarousel } from "@/components/home/SponsorCarousel";
import { StatsStrip } from "@/components/home/StatsStrip";
import { UpcomingEvents } from "@/components/home/UpcomingEvents";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { listUpcomingEvents } from "@/services/events";
import { mediaUrl, publicSizes } from "@/lib/media";
import { listSponsors } from "@/services/sponsors";
import { getPublicStats } from "@/services/stats";

// Always rendered per request. Without this, Next.js would build the page once with the
// failure message below (no API exists at build time) and serve that forever.
export const dynamic = "force-dynamic";

// Each section fails on its own: a broken counter must not hide the events.
async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch {
    return null;
  }
}

export default async function Home() {
  const [stats, events, sponsors] = await Promise.all([orNull(getPublicStats()), orNull(listUpcomingEvents(3)), orNull(listSponsors())]);

  return (
    <>
      <SiteHeader current="Home" />
      <main>
        <Hero />
        <div className="mx-auto grid max-w-7xl items-start gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_22rem]">
          <StatsStrip stats={stats} />
          <JoinCard />
        </div>
        <div className="mx-auto max-w-7xl space-y-14 px-4 py-8 sm:px-6">
          <UpcomingEvents events={events} />
          <SponsorCarousel sponsors={sponsors?.map((sponsor) => ({ ...sponsor, logoUrl: sponsor.logo_path ? mediaUrl(sponsor.logo_path) : null, logoSizes: sponsor.logo ? publicSizes(sponsor.logo) : [] })) ?? null} />
        </div>
        <div className="mt-14">
          <PartnerBand />
        </div>
      </main>
      <SiteFooter flush />
    </>
  );
}
