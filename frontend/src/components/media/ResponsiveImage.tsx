import { LeafIcon } from "@/components/icons";

// One size of a picture: where it is read from, and its width in pixels.
export type ImageSize = { src: string; width: number };

type Props = {
  sizes: ImageSize[];
  alt: string;
  // A picture that only decorates is hidden from screen readers (empty description).
  decorative?: boolean;
  // The frame's width divided by its height. Without it, the picture's own shape is used.
  ratio?: number;
  width?: number | null;
  height?: number | null;
  // Where the subject is, 0 to 1 from the left and from the top; the frame trims around it.
  focal?: { x: number; y: number };
  // How wide the picture is on screen, for choosing a size, such as "(min-width: 1024px) 33vw, 100vw".
  displayWidths?: string;
  // Only the one picture visible when the page opens: it loads at once and first. The rest are lazy.
  priority?: boolean;
  // "contain" shows the whole picture inside the frame (a logo); the default trims around the focal point.
  fit?: "cover" | "contain";
  // Fill a frame the page sizes itself (a fixed height or width) instead of making one from the shape.
  fill?: boolean;
  className?: string;
};

// A picture in a frame of a fixed shape, so the page does not jump while it loads. The browser
// chooses the smallest size that is sharp enough for the screen from the sizes that already exist:
// nothing is resized again, and a missing picture shows a plain placeholder instead of a broken one.
// It has no state, so it works in server and client components alike.
export function ResponsiveImage({ sizes, alt, decorative = false, ratio, width, height, focal, displayWidths = "100vw", priority = false, fill = false, fit = "cover", className = "" }: Props) {
  const shape = ratio ?? (width && height ? width / height : 4 / 3);
  const frame = `relative block w-full overflow-hidden ${fill ? "h-full" : ""} ${className}`;
  const space = fill ? undefined : { aspectRatio: shape };
  if (sizes.length === 0) {
    return (
      <span aria-hidden="true" className={`${frame} flex items-center justify-center bg-gradient-to-br from-brand-green to-brand-green-dark text-brand-lime`} style={space}>
        <LeafIcon className="h-10 w-10" />
      </span>
    );
  }
  const ordered = [...sizes].sort((a, b) => a.width - b.width);
  const widest = ordered[ordered.length - 1];
  const point = focal ? `${Math.round(focal.x * 100)}% ${Math.round(focal.y * 100)}%` : "50% 50%";
  return (
    <span className={frame} style={space}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the sizes are already made; Next's optimizer would resize them again */}
      <img
        src={widest.src}
        srcSet={ordered.map((size) => `${size.src} ${size.width}w`).join(", ")}
        sizes={displayWidths}
        alt={decorative ? "" : alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        className={`absolute inset-0 h-full w-full ${fit === "contain" ? "object-contain" : "object-cover"}`}
        style={{ objectPosition: point }}
      />
    </span>
  );
}
