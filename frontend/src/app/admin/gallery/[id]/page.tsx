import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PHOTO_ALT_MAX, PHOTO_CAPTION_MAX } from "@/api/types";
import { AlbumForm } from "@/components/admin/AlbumForm";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { AlbumPhotoUploader } from "@/components/admin/AlbumPhotoUploader";
import { PublishAlbum } from "@/components/admin/PublishAlbum";
import { FIELD } from "@/components/auth/AuthCard";
import { PhotoTile } from "@/components/gallery/PhotoTile";
import { previewSizes } from "@/components/media/ImageTile";
import { ResponsiveImage } from "@/components/media/ResponsiveImage";
import { ALBUM_NOTICES, PHOTO_DESCRIPTION_HELP, STATUS_COLOURS, STATUS_LABELS } from "@/content/admin-gallery";
import { mediaUrl } from "@/lib/media";
import { noticeFor } from "@/lib/notices";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { getAlbum, listEventChoices } from "@/services/admin-gallery";
import { listImages } from "@/services/admin-images";
import { portalUser } from "@/services/portal";

import { deleteAlbum, movePhoto, removePhoto, updatePhoto, useLibraryPhoto } from "../actions";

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
  const room = album.max_photos - album.photos.length;
  // Photos already in the library that this album does not hold yet.
  const library = manage && room > 0 ? ((await listImages("gallery", 1))?.items ?? []) : [];
  const inAlbum = new Set(album.photos.map((photo) => photo.id));
  const others = library.filter((image) => !inAlbum.has(image.id));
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
        <PublishAlbum
          key={album.version}
          id={hidden.id}
          version={hidden.version}
          mode={album.can_publish ? "publish" : "unpublish"}
          note={album.can_publish ? "Save any changes first: this publishes what is saved. A big album is published a few photos at a time." : undefined}
        />
      ) : null}
      {manage && album.status === "draft" && album.public_copies_left > 0 ? (
        <div className="mt-4 rounded-md bg-brand-gold-soft p-3 text-sm">
          <p>
            {album.public_copies_left} {album.public_copies_left === 1 ? "photo of this draft still has" : "photos of this draft still have"} public copies left by an unfinished publish or unpublish. They are not listed anywhere, but anyone holding a photo&apos;s address can open it.
          </p>
          <PublishAlbum key={`left-${album.version}`} id={hidden.id} version={hidden.version} mode="withdraw" label={`Finish Removing Public Copies (${album.public_copies_left})`} />
        </div>
      ) : null}
      {manage && album.status === "draft" && !album.can_publish ? (
        <p className="mt-4 rounded-md bg-brand-gold-soft p-3 text-sm">To publish this album, add at least one photo.</p>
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
          <AlbumPhotoUploader albumId={album.id} room={room} />
        </div>
      ) : null}
      {manage && others.length > 0 ? (
        <section aria-labelledby="library" className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
          <h2 id="library" className="font-bold">
            Use photos from the library
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {others.map((image) => (
              <li key={image.id} className="overflow-hidden rounded-lg border border-gray-200">
                <ResponsiveImage sizes={previewSizes(image)} alt={image.alt_text ?? "A library photo"} decorative={image.decorative} width={image.width} height={image.height} ratio={3 / 2} focal={{ x: image.focal_x, y: image.focal_y }} displayWidths="(min-width: 640px) 200px, 100vw" />
                <form action={useLibraryPhoto} className="p-2">
                  <input type="hidden" name="id" value={album.id} />
                  <input type="hidden" name="asset" value={image.id} />
                  <button type="submit" className="rounded-md border border-brand-green px-3 py-1.5 text-sm font-semibold text-brand-green hover:bg-brand-green-soft">
                    Add to this album
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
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
                  {photo.picture ? (
                    <div className="w-full sm:w-48">
                      <ResponsiveImage sizes={previewSizes(photo.picture)} alt={photo.alt_text ?? "A photo in this album"} decorative={photo.picture.decorative} ratio={3 / 2} focal={{ x: photo.picture.focal_x, y: photo.picture.focal_y }} displayWidths="(min-width: 640px) 192px, 100vw" className="rounded-lg" />
                    </div>
                  ) : (
                    <PhotoTile src={photo.thumb_key ?? photo.storage_key ? mediaUrl((photo.thumb_key ?? photo.storage_key) as string) : null} className="aspect-[4/3] w-full rounded-lg sm:w-48" />
                  )}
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
                          <input name="alt_text" maxLength={PHOTO_ALT_MAX} defaultValue={photo.alt_text ?? ""} placeholder={`Left empty: "Photo from ${album.title}"`} className={FIELD} />
                          <span className="block text-xs font-normal text-muted">{PHOTO_DESCRIPTION_HELP}</span>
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
          <p className="my-3 text-muted">The album is removed for good. Photos from the library go back to the library; older photos are deleted.</p>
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
