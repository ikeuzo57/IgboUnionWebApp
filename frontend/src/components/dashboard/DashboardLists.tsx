import Link from "next/link";

import type { Activity, EventSummary, GallerySummary } from "@/api/types";
import { CalendarIcon, ImageIcon, UsersIcon, WalletIcon } from "@/components/icons";
import { PhotoTile } from "@/components/gallery/PhotoTile";
import { ACTIVITY_TEXT } from "@/content/admin-dashboard";
import { dateBlock, formatDay, formatStart } from "@/lib/format";
import { mediaUrl, publicSizes } from "@/lib/media";
import { formatCents } from "@/lib/money";

const CARD = "rounded-xl border border-gray-200 bg-white p-5 shadow-sm";
const VIEW_ALL = "text-sm font-semibold text-brand-green hover:underline";
const ICONS = { dues_payment: WalletIcon, new_member: UsersIcon, attendance: CalendarIcon, event: CalendarIcon, album: ImageIcon, sponsor: UsersIcon } as const;

function sentence(activity: Activity): string {
  switch (activity.kind) {
    case "dues_payment":
      return ACTIVITY_TEXT.dues_payment(activity.name);
    case "new_member":
      return ACTIVITY_TEXT.new_member(activity.name);
    case "attendance":
      return ACTIVITY_TEXT.attendance(activity.title);
    case "event":
      return ACTIVITY_TEXT.event(activity.title);
    case "album":
      return ACTIVITY_TEXT.album(activity.title);
    default:
      return ACTIVITY_TEXT.sponsor(activity.title);
  }
}

// The last ten things that happened, in plain words. A payment says who paid and how much, never what
// anyone owes.
export function RecentActivities({ activities }: { activities: Activity[] }) {
  return (
    <section aria-labelledby="activities" className={CARD}>
      <h2 id="activities" className="font-bold">
        Recent Activities
      </h2>
      {activities.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Nothing happened in this range.</p>
      ) : (
        <ul className="mt-3 space-y-4">
          {activities.map((activity, index) => {
            const Icon = ICONS[activity.kind];
            return (
              <li key={`${activity.kind}-${activity.occurred_at}-${index}`} className="flex gap-3 text-sm">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-green" />
                <p className="min-w-0">
                  <span className="block">
                    {sentence(activity)}
                    {activity.kind === "dues_payment" && activity.amount_cents !== null ? ` (${formatCents(activity.amount_cents)})` : ""}
                  </span>
                  <span className="block text-xs text-muted">{formatDay(activity.occurred_at)}</span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// The covers of the newest published albums, as the Gallery shows them.
export function GalleryHighlights({ albums }: { albums: GallerySummary[] }) {
  const covers = albums.filter((album) => album.cover);
  return (
    <section aria-labelledby="highlights" className={CARD}>
      <div className="flex items-center justify-between">
        <h2 id="highlights" className="font-bold">
          Gallery Highlights
        </h2>
        <Link href="/gallery" className={VIEW_ALL}>
          View all
        </Link>
      </div>
      {covers.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No albums are published yet.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-2 gap-3">
          {covers.map((album) => {
            const cover = album.cover!;
            const file = cover.thumb_key ?? cover.storage_key;
            return (
              <li key={album.id}>
                <Link href={`/gallery/${album.id}`} aria-label={album.title} className="block overflow-hidden rounded-lg">
                  <PhotoTile
                    src={file ? mediaUrl(file) : null}
                    sizes={publicSizes(cover)}
                    focal={{ x: cover.focal_x, y: cover.focal_y }}
                    displayWidths="(min-width: 1024px) 12vw, 40vw"
                    className="aspect-[4/3] w-full"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function UpcomingEvents({ events }: { events: EventSummary[] }) {
  return (
    <section aria-labelledby="upcoming" className={CARD}>
      <div className="flex items-center justify-between">
        <h2 id="upcoming" className="font-bold">
          Upcoming Events
        </h2>
        <Link href="/events" className={VIEW_ALL}>
          View all
        </Link>
      </div>
      {events.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Nothing is scheduled yet.</p>
      ) : (
        <ul className="mt-3 space-y-4">
          {events.map((event) => {
            const date = dateBlock(event.starts_at);
            return (
              <li key={event.id} className="flex gap-3">
                <p aria-hidden="true" className="w-12 shrink-0 rounded-lg bg-brand-green-soft py-1 text-center text-xs font-bold uppercase leading-tight">
                  {date.month}
                  <span className="block text-lg">{date.day}</span>
                </p>
                <p className="min-w-0 text-sm">
                  <Link href={`/events/${event.id}`} className="font-bold hover:text-brand-green">
                    {event.title}
                  </Link>
                  <span className="block text-muted">{formatStart(event.starts_at)}</span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
