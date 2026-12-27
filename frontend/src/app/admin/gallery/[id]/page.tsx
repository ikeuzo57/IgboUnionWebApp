import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PHOTO_ALT_MAX, PHOTO_CAPTION_MAX } from "@/api/types";
import { AlbumForm } from "@/components/admin/AlbumForm";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { PhotoUploader } from "@/components/admin/PhotoUploader";
import { FIELD } from "@/components/auth/AuthCard";
import { PhotoTile } from "@/components/gallery/PhotoTile";
import { ALBUM_NOTICES, STATUS_COLOURS, STATUS_LABELS } from "@/content/admin-gallery";
import { mediaUrl } from "@/lib/media";
import { noticeFor } from "@/lib/notices";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { getAlbum, listEventChoices } from "@/services/admin-gallery";
import { portalUser } from "@/services/portal";

import { deleteAlbum, movePhoto, publishAlbum, removePhoto, unpublishAlbum, updatePhoto } from "../actions";

export const metadata: Metadata = { title: "Album | Igbo Union of Saint Louis" };

const SECTION = "/admin/gallery";
const DANGER = "rounded-md bg-brand-red px-4 py-2 font-semibold text-white";
const SMALL = "rounded-md border border-gray-300 px-3 py-1 font-semibold text-muted hover:bg-gray-50 disabled:opacity-40";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

export default async function AdminAlbumPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const me = await portalUser(`${SECTION}/${id}`);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const album = await getAlbum(id);
  if (!album) notFound();
  const notice = noticeFor(ALBUM_NOTICES, (await searchParams).notice);
  const manage = album.can_manage;
  const events = manage ? ((await listEventChoices())?.items ?? []) : [];
  const hidden = { id: album.id, version: album.version };
  const last = album.photos.length - 1;
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title={album.title} intro={`${album.photos.length} of ${album.max_photos} photos`}>
      <p className="text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to Gallery Management
        </Link>
        {" · "}
        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_COLOURS[album.status]}`}>{STATUS_LABELS[album.status]}</span>
        {album.status === "published" ? (
          <>
            {" · "}
            <Link href={`/gallery/${album.id}`} prefetch={false} className="font-semibold text-brand-green underline">
              See it on the Gallery
            </Link>
          </>
        ) : null}
      </p>
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mt-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      {manage && (album.can_publish || album.can_unpublish) ? (
        <form action={album.can_publish ? publishAlbum : unpublishAlbum} className="mt-4">
          <input type="hidden" name="id" value={hidden.id} />
          <input type="hidden" name="version" value={hidden.version} />
          <button type="submit" className={album.can_publish ? "rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark" : "rounded-md border border-brand-green px-4 py-2 font-semibold text-brand-green hover:bg-brand-green-soft"}>
            {album.can_publish ? "Publish Album" : "Unpublish Album"}
          </button>
          {album.can_publish ? <p className="mt-1 text-xs text-muted">Save any changes first: this publishes what is saved.</p> : null}
        </form>
      ) : null}
      {manage && album.status === "draft" && !album.can_publish ? (
        <p className="mt-4 rounded-md bg-brand-gold-soft p-3 text-sm">To publish this album, add at least one photo and describe every photo.</p>
      ) : null}
      {manage ? (
        <section aria-labelledby="details" className="mt-6">
          <h2 id="details" className="mb-2 font-bold">
            Album details
          </h2>
          {/* The key remounts the form after a save, so it shows what is now stored. */}
          <AlbumForm key={album.version} events={events} album={{ id: album.id, version: album.version, title: album.title, category: album.category, event_id: album.event_id ?? "" }} />
        </section>
      ) : null}
      {manage ? (
        <div className="mt-6">
          <PhotoUploader albumId={album.id} albumTitle={album.title} room={album.max_photos - album.photos.length} />
        </div>
      ) : null}
      <section aria-labelledby="photos" className="mt-6">
        <h2 id="photos" className="mb-2 font-bold">
          Photos
        </h2>
        {album.photos.length === 0 ? (
          <p className="text-sm text-muted">No photos yet.</p>
        ) : (
          <ol className="space-y-4">
            {album.photos.map((photo, index) => (
              <li key={photo.id} className="rounded-xl border border-gray-200 bg-white p-4 text-sm shadow-sm">
                <div className="flex flex-col gap-4 sm:flex-row">
                  <PhotoTile src={mediaUrl(photo.thumb_key ?? photo.storage_key)} className="aspect-[4/3] w-full rounded-lg sm:w-48" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted">
                      Photo {index + 1}
                      {index === 0 ? " (the cover)" : ""}
                    </p>
                    {manage ? (
                      <form action={updatePhoto} className="mt-1 space-y-2">
                        <input type="hidden" name="id" value={album.id} />
                        <input type="hidden" name="photo" value={photo.id} />
                        <label className="block font-semibold">
                          Description
                          <input name="alt_text" required maxLength={PHOTO_ALT_MAX} defaultValue={photo.alt_text ?? ""} className={FIELD} />
                        </label>
                        <label className="block font-semibold">
                          Caption (optional)
                          <input name="caption" maxLength={PHOTO_CAPTION_MAX} defaultValue={photo.caption ?? ""} className={FIELD} />
                        </label>
                        <button type="submit" className="rounded-md bg-brand-green px-4 py-1.5 font-semibold text-white hover:bg-brand-green-dark">
                          Save Photo
                        </button>
                      </form>
                    ) : (
                      <p className="mt-1">
                        {photo.alt_text}
                        {photo.caption ? <span className="block text-muted">{photo.caption}</span> : null}
                      </p>
                    )}
                    {manage ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {(["up", "down"] as const).map((direction) => (
                          <form key={direction} action={movePhoto}>
                            <input type="hidden" name="id" value={album.id} />
                            <input type="hidden" name="photo" value={photo.id} />
                            <input type="hidden" name="direction" value={direction} />
                            <button type="submit" disabled={direction === "up" ? index === 0 : index === last} aria-label={`Move photo ${index + 1} ${direction}`} className={SMALL}>
                              {direction === "up" ? "Move Up" : "Move Down"}
                            </button>
                          </form>
                        ))}
                        {/* The file is deleted, so it takes a second click. */}
                        <details>
                          <summary className="cursor-pointer font-semibold text-brand-red">Remove photo {index + 1}</summary>
                          <form action={removePhoto} className="mt-2">
                            <input type="hidden" name="id" value={album.id} />
                            <input type="hidden" name="photo" value={photo.id} />
                            <button type="submit" className={DANGER}>
                              Yes, Remove the Photo
                            </button>
                          </form>
                        </details>
                      </div>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      {manage && album.can_delete ? (
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer font-semibold text-brand-red">Delete this draft album</summary>
          <p className="my-3 text-muted">The album and all its photos are removed for good.</p>
          <form action={deleteAlbum}>
            <input type="hidden" name="id" value={hidden.id} />
            <input type="hidden" name="version" value={hidden.version} />
            <button type="submit" className={DANGER}>
              Yes, Delete the Album
            </button>
          </form>
        </details>
      ) : null}
    </PortalShell>
  );
}
