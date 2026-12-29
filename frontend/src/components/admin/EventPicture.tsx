import Link from "next/link";

import type { AdminEventDetail, MediaImage } from "@/api/types";
import { choosePicture, removePicture } from "@/app/admin/events/actions";
import { EventPictureUploader } from "@/components/admin/EventPictureUploader";
import { PicturePreview } from "@/components/admin/PicturePreview";
import { previewSizes } from "@/components/media/ImageTile";
import { ResponsiveImage } from "@/components/media/ResponsiveImage";
import { OLD_PICTURE_NOTE, PHOTO_CONSENT, PICTURE_NOTE, PICTURE_SIZE_TIP } from "@/content/admin-events";
import { needsDescription } from "@/content/admin-images";
import { SLOTS } from "@/content/media-slots";

const BUTTON = "rounded-md border px-3 py-1.5 text-sm font-semibold";

// The picture as each public frame will show it, trimmed around the focal point.
function Frames({ image }: { image: MediaImage }) {
  const sizes = previewSizes(image);
  const focal = { x: image.focal_x, y: image.focal_y };
  return (
    <div className="mt-3 flex flex-wrap items-start gap-4">
      {SLOTS.event.frames.map((frame) => (
        <figure key={frame.label} className={frame.ratio > 1 ? "min-w-0 flex-1 basis-60" : "w-40"}>
          <ResponsiveImage sizes={sizes} alt={image.alt_text ?? "The picture"} decorative={image.decorative} ratio={frame.ratio} focal={focal} displayWidths="(min-width: 640px) 320px, 100vw" className="rounded-lg" />
          <figcaption className="mt-1 text-xs text-muted">{frame.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}

type Props = { event: AdminEventDetail; legacyUrl: string | null; library: MediaImage[] };

// The event's picture, kept apart from the text form: a picture changes at once, and a change to it
// never depends on whether the text could be saved. A reader who cannot edit only looks.
export function EventPicture({ event, legacyUrl, library }: Props) {
  const { picture } = event;
  const hidden = (
    <>
      <input type="hidden" name="id" value={event.id} />
      <input type="hidden" name="version" value={event.version} />
    </>
  );
  const others = library.filter((image) => image.id !== picture?.id);
  return (
    <section aria-labelledby="event-picture" className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      <h2 id="event-picture" className="font-bold">
        Picture
      </h2>
      {picture ? (
        <>
          <Frames image={picture} />
          {needsDescription(picture) ? (
            <p role="status" className="mt-3 rounded-md bg-brand-gold-soft p-3">
              This picture has no description yet. It is needed before the event can go on the public site.{" "}
              <Link href={`/admin/images/${picture.id}`} prefetch={false} className="font-semibold text-brand-green underline">
                Add one
              </Link>
            </p>
          ) : null}
          <p className="mt-3">
            <Link href={`/admin/images/${picture.id}`} prefetch={false} className="font-semibold text-brand-green underline">
              Set the focal point or description
            </Link>
          </p>
        </>
      ) : legacyUrl ? (
        <>
          <PicturePreview url={legacyUrl} chosen={false} />
          <p className="mt-2 text-xs text-muted">{OLD_PICTURE_NOTE}</p>
        </>
      ) : (
        <p className="mt-2 text-muted">No picture yet.</p>
      )}
      {event.can_edit ? (
        <>
          <p className="mt-3 text-xs text-muted">{PICTURE_NOTE}</p>
          {picture || legacyUrl ? (
            <form action={removePicture} className="mt-3">
              {hidden}
              <button type="submit" className={`${BUTTON} border-brand-red text-brand-red hover:bg-brand-red-soft`}>
                Remove picture
              </button>
            </form>
          ) : null}
          {others.length > 0 ? (
            <div className="mt-5">
              <h3 className="font-semibold">Use one from the library</h3>
              <ul className="mt-2 grid gap-3 sm:grid-cols-3">
                {others.map((image) => (
                  <li key={image.id} className="overflow-hidden rounded-lg border border-gray-200">
                    <ResponsiveImage sizes={previewSizes(image)} alt={image.alt_text ?? "A library picture"} decorative={image.decorative} width={image.width} height={image.height} ratio={4 / 3} displayWidths="(min-width: 640px) 200px, 100vw" />
                    <form action={choosePicture} className="p-2">
                      {hidden}
                      <input type="hidden" name="asset" value={image.id} />
                      <button type="submit" className={`${BUTTON} border-brand-green text-brand-green hover:bg-brand-green-soft`}>
                        Use this picture
                      </button>
                      {needsDescription(image) ? <span className="mt-1 block text-xs text-muted">No description yet</span> : null}
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="mt-5">
            <EventPictureUploader id={event.id} version={event.version} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {PHOTO_CONSENT} {PICTURE_SIZE_TIP}
          </p>
        </>
      ) : null}
    </section>
  );
}
