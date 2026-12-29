import type { PublicPicture } from "@/api/types";
import { LeafIcon } from "@/components/icons";
import { ResponsiveImage } from "@/components/media/ResponsiveImage";
import { mediaUrl, publicSizes } from "@/lib/media";

function EventImagePlaceholder() {
  // Shown for an event with no picture.
  return (
    <div
      aria-hidden="true"
      className="flex h-48 w-full items-center justify-center rounded-2xl bg-gradient-to-br from-brand-green to-brand-green-dark text-brand-lime sm:h-44 sm:w-44 lg:h-52 lg:w-52"
    >
      <LeafIcon className="h-12 w-12" />
    </div>
  );
}

// The event's picture at the size of the placeholder it replaces. Server components only: the
// address is built from a setting the browser does not have.
export function EventImage({ picture, path, title }: { picture?: PublicPicture | null; path: string | null; title: string }) {
  const sizes = picture ? publicSizes(picture) : [];
  if (picture && sizes.length > 0) {
    // A picture from the image library: the browser picks the size that suits the frame, and the
    // frame trims around the focal point. The frame is the same size as the placeholder's.
    return (
      <div className="h-48 w-full overflow-hidden rounded-2xl sm:h-44 sm:w-44 lg:h-52 lg:w-52">
        <ResponsiveImage fill sizes={sizes} alt={picture.alt_text ?? title} decorative={picture.decorative} focal={{ x: picture.focal_x, y: picture.focal_y }} displayWidths="(min-width: 1024px) 208px, (min-width: 640px) 176px, 100vw" />
      </div>
    );
  }
  const url = path ? mediaUrl(path) : null;
  if (!url) return <EventImagePlaceholder />;
  // eslint-disable-next-line @next/next/no-img-element -- served by Storage, already sized by the API
  return <img src={url} alt={title} className="h-48 w-full rounded-2xl object-cover sm:h-44 sm:w-44 lg:h-52 lg:w-52" />;
}
