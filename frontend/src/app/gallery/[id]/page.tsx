import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { GALLERY_CATEGORIES } from "@/api/types";
import { PhotoViewer } from "@/components/gallery/PhotoViewer";
import { mediaUrl, publicSizes } from "@/lib/media";
import { getGallery } from "@/services/galleries";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const gallery = await getGallery((await params).id);
  if (!gallery) return { title: "Album not found | Igbo Union of Saint Louis" };
  return { title: `${gallery.title} | Igbo Union of Saint Louis` };
}

export default async function GalleryAlbumPage({ params }: Props) {
  const gallery = await getGallery((await params).id);
  if (!gallery) notFound();
  const category = GALLERY_CATEGORIES.find((c) => c.value === gallery.category)?.label;
  const photos = gallery.photos.map((photo) => ({
    id: photo.id,
    // An older photo is one file; a photo from the image library offers every size.
    src: photo.storage_key ? mediaUrl(photo.storage_key) : null,
    // The grid loads the small copy when there is one; the viewer opens the full picture.
    thumb: photo.thumb_key ? mediaUrl(photo.thumb_key) : null,
    sizes: publicSizes(photo),
    focal: { x: photo.focal_x, y: photo.focal_y },
    // A photo marked as decoration is silent. Otherwise: its description, its caption or the title.
    alt: photo.decorative ? "" : photo.alt_text || photo.caption || gallery.title,
    caption: photo.caption,
  }));

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Link href="/gallery" className="text-sm font-semibold text-brand-green hover:underline">
        &larr; All albums
      </Link>
      <h1 className="mt-4 font-serif text-3xl font-bold sm:text-4xl">{gallery.title}</h1>
      <p className="mt-2 text-sm text-muted">
        {category} &bull; {photos.length} {photos.length === 1 ? "photo" : "photos"}
      </p>

      <div className="mt-8">
        {photos.length > 0 ? (
          <PhotoViewer photos={photos} />
        ) : (
          <p className="rounded-xl border border-dashed border-gray-300 p-10 text-center text-muted">
            There are no photos in this album yet.
          </p>
        )}
      </div>
    </main>
  );
}
