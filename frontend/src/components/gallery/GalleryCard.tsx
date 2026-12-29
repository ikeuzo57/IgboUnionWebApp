import Link from "next/link";

import type { GallerySummary } from "@/api/types";
import { PhotoTile } from "@/components/gallery/PhotoTile";
import type { ImageSize } from "@/components/media/ResponsiveImage";

// src is an older cover's file address, and sizes a library cover's addresses, both worked out on
// the server (null or empty when there is none).
export function GalleryCard({ gallery, src, sizes }: { gallery: GallerySummary; src: string | null; sizes?: ImageSize[] }) {
  const count = `${gallery.photo_count} ${gallery.photo_count === 1 ? "photo" : "photos"}`;
  return (
    <li>
      <Link
        href={`/gallery/${gallery.id}`}
        aria-label={`${gallery.title}, ${count}`}
        className="group relative block overflow-hidden rounded-xl border border-gray-200"
      >
        <PhotoTile
          src={src}
          sizes={sizes}
          focal={gallery.cover ? { x: gallery.cover.focal_x, y: gallery.cover.focal_y } : undefined}
          displayWidths="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
          className="aspect-[4/3] w-full transition-transform group-hover:scale-105"
        />
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-3 pt-10 text-white">
          <span className="block font-bold">{gallery.title}</span>
          <span className="block text-xs text-white/85">{count}</span>
        </span>
      </Link>
    </li>
  );
}
