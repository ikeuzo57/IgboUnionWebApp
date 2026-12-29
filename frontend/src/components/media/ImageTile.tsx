import Link from "next/link";

import type { MediaImage } from "@/api/types";
import { ResponsiveImage } from "@/components/media/ResponsiveImage";
import { needsDescription } from "@/content/admin-images";
import { SLOTS, isTooSmall } from "@/content/media-slots";

// The preview address of each size. It is this site's own address, so the browser sends its
// sign-in with the request, and FastAPI decides whether the picture may be seen.
export const previewSizes = (image: MediaImage) => image.variants.map((size) => ({ src: `/admin/images/file/${image.id}/${size.id}`, width: size.width }));

export function ImageTile({ image }: { image: MediaImage }) {
  const flags = [needsDescription(image) ? "Needs a description" : null, isTooSmall(image.purpose, image.width) ? "Small for its use" : null].filter(Boolean);
  return (
    <li className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <ResponsiveImage sizes={previewSizes(image)} alt={image.alt_text ?? SLOTS[image.purpose].label} decorative={image.decorative} width={image.width} height={image.height} ratio={4 / 3} displayWidths="(min-width: 1024px) 220px, (min-width: 640px) 33vw, 100vw" />
      <div className="p-4 text-sm">
        <p className="font-bold">{SLOTS[image.purpose].label}</p>
        <p className="mt-1 text-muted">
          {image.width} × {image.height} pixels
        </p>
        {flags.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-1">
            {flags.map((flag) => (
              <li key={flag} className="rounded bg-brand-gold-soft px-2 py-0.5 text-xs font-semibold text-brand-gold-dark">
                {flag}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-3 text-right">
          <Link href={`/admin/images/${image.id}`} prefetch={false} aria-label={`Open the ${SLOTS[image.purpose].label.toLowerCase()} uploaded ${image.created_at.slice(0, 10)}`} className="rounded-md border border-brand-green px-3 py-1 font-semibold text-brand-green hover:bg-brand-green-soft">
            Open
          </Link>
        </div>
      </div>
    </li>
  );
}
