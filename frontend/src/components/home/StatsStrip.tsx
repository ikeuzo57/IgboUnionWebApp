import type { PublicStats } from "@/api/types";
import { CalendarIcon, DocumentIcon, GlobeIcon, HeartHandIcon, UsersIcon } from "@/components/icons";

const TILES = [
  { key: "members", label: "Active Members", icon: UsersIcon, color: "text-brand-green" },
  { key: "events_this_year", label: "Events This Year", icon: CalendarIcon, color: "text-brand-red" },
  { key: "newsletters", label: "Newsletters", icon: DocumentIcon, color: "text-brand-gold" },
  { key: "programs", label: "Community Programs", icon: GlobeIcon, color: "text-brand-green" },
  { key: "sponsors", label: "Sponsors & Partners", icon: HeartHandIcon, color: "text-brand-red" },
] as const satisfies readonly { key: keyof PublicStats; label: string; icon: unknown; color: string }[];

// A count nobody has recorded yet is left out rather than shown as zero.
export function StatsStrip({ stats }: { stats: PublicStats | null }) {
  const tiles = stats ? TILES.filter((tile) => stats[tile.key] !== null) : [];
  if (tiles.length === 0) return <div />;
  return (
    <section aria-label="The Union in numbers">
      <ul className="grid grid-cols-2 gap-y-8 sm:grid-cols-3 xl:grid-cols-5">
        {tiles.map(({ key, label, icon: Icon, color }) => (
          <li key={key} className="text-center">
            <Icon className={`mx-auto h-9 w-9 ${color}`} />
            <p className="mt-2 text-3xl font-bold">{new Intl.NumberFormat("en-US").format(stats![key]!)}</p>
            <p className="text-sm text-muted">{label}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
