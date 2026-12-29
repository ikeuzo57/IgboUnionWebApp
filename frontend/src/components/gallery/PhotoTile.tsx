import { ImageIcon } from "@/components/icons";
import { ResponsiveImage, type ImageSize } from "@/components/media/ResponsiveImage";

// A photo, or a stand-in tile when the file is not available (no media address configured, or
// local sample data). The picture is always decorative here: its meaning is carried by the
// surrounding link or button, which has an accessible name.
// A photo from the image library comes with several sizes (sizes): the browser takes the one that
// suits the tile, and the tile trims around the focal point. An older photo is one file (src).
type Props = { src: string | null; sizes?: ImageSize[]; focal?: { x: number; y: number }; displayWidths?: string; className?: string };

export function PhotoTile({ src, sizes, focal, displayWidths, className = "" }: Props) {
  if (sizes && sizes.length > 0) {
    return (
      <div className={`relative overflow-hidden ${className}`}>
        <ResponsiveImage fill sizes={sizes} alt="" decorative focal={focal} displayWidths={displayWidths} />
      </div>
    );
  }
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- files are served from the public bucket as they are
    return <img src={src} alt="" loading="lazy" decoding="async" className={`object-cover ${className}`} />;
  }
  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center bg-gradient-to-br from-brand-green to-brand-green-dark text-brand-lime ${className}`}
    >
      <ImageIcon className="h-10 w-10" />
    </div>
  );
}
