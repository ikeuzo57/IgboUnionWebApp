import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { GALLERY_CATEGORIES } from "@/api/types";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { PhotoTile } from "@/components/gallery/PhotoTile";
import { previewSizes } from "@/components/media/ImageTile";
import { ResponsiveImage } from "@/components/media/ResponsiveImage";
import { ALBUM_NOTICES, ALBUM_VIEWS, SEARCH_PAGE_MAX, STATUS_COLOURS, STATUS_LABELS, albumViewFrom, type AlbumView } from "@/content/admin-gallery";
import { mediaUrl } from "@/lib/media";
import { noticeFor } from "@/lib/notices";
import { PAGE_SIZE, canOpen, pageFrom } from "@/lib/portal";
import { listAlbums } from "@/services/admin-gallery";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Gallery Management | Igbo Union of Saint Louis" };

const SECTION = "/admin/gallery";

function url(view: AlbumView, page = 1): string {
  const params = new URLSearchParams({ view });
  if (page > 1) params.set("page", String(page));
  return `${SECTION}?${params}`;
}

type Query = { view?: string; page?: string; notice?: string };

export default async function AdminGalleryPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const view = albumViewFrom(query.view);
  const page = Math.min(pageFrom(query.page), SEARCH_PAGE_MAX);
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const albums = await listAlbums(view, page);
  if (!albums) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const notice = noticeFor(ALBUM_NOTICES, query.notice);
  const pages = Math.max(1, Math.ceil(albums.total / PAGE_SIZE));
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Gallery Management" intro="Photo albums for the public Gallery. An album shows publicly only once it is published.">
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mb-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      {me.permissions.includes("content.manage") ? (
        <div className="flex justify-end">
          <Link href={`${SECTION}/new`} prefetch={false} className="rounded-md bg-brand-green px-4 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark">
            Add Album
          </Link>
        </div>
      ) : null}
      <nav aria-label="Filter by status" className="mt-4 flex flex-wrap gap-2">
        {ALBUM_VIEWS.map((item) => (
          <Link
            key={item.value}
            href={url(item.value)}
            prefetch={false}
            aria-current={item.value === view ? "true" : undefined}
            className={`rounded-full border px-4 py-1 text-sm font-semibold ${item.value === view ? "border-brand-green bg-brand-green text-white" : "border-gray-300 text-muted"}`}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {albums.items.length === 0 ? (
        <p className="mt-6 text-muted">No albums to show.</p>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {albums.items.map((album) => (
            <li key={album.id} className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
              {album.cover?.picture ? (
                <ResponsiveImage sizes={previewSizes(album.cover.picture)} alt="" decorative ratio={4 / 3} focal={{ x: album.cover.picture.focal_x, y: album.cover.picture.focal_y }} displayWidths="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
              ) : (
                <PhotoTile src={album.cover?.thumb_key ?? album.cover?.storage_key ? mediaUrl((album.cover.thumb_key ?? album.cover.storage_key) as string) : null} className="aspect-[4/3] w-full" />
              )}
              <div className="p-4 text-sm">
                <p className="break-words font-bold">{album.title}</p>
                <p className="mt-1 text-muted">
                  {GALLERY_CATEGORIES.find((category) => category.value === album.category)?.label} · {album.photo_count} {album.photo_count === 1 ? "photo" : "photos"}
                </p>
                <div className="mt-3 flex items-center justify-between">
                  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_COLOURS[album.status]}`}>{STATUS_LABELS[album.status]}</span>
                  <Link
                    href={`${SECTION}/${album.id}`}
                    prefetch={false}
                    aria-label={`Open ${album.title}`}
                    className="rounded-md border border-brand-green px-3 py-1 font-semibold text-brand-green hover:bg-brand-green-soft"
                  >
                    Open
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 || page > 1 ? (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={url(view, Math.min(page - 1, pages))} prefetch={false} className="font-semibold text-brand-green underline">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={url(view, page + 1)} prefetch={false} className="font-semibold text-brand-green underline">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </PortalShell>
  );
}
