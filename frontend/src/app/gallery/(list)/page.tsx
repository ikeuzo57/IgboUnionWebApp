import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { GALLERY_CATEGORIES } from "@/api/types";
import { GalleryCard } from "@/components/gallery/GalleryCard";
import { PageBanner } from "@/components/PageBanner";
import { galleryHref, GALLERY_PAGE_SIZE, parseGalleryQuery } from "@/lib/gallery-query";
import { mediaUrl, publicSizes } from "@/lib/media";
import { listGalleries } from "@/services/galleries";

export const metadata: Metadata = {
  title: "Gallery | Igbo Union of Saint Louis",
  description: "Photo albums from Igbo Union of Saint Louis events and activities.",
};

export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseGalleryQuery(await searchParams);
  const page = await listGalleries(query);
  // A page number past the end (an old link, or albums removed) goes back to the first page.
  if (page.items.length === 0 && page.total > 0) redirect(galleryHref({ ...query, page: 1 }));
  const pages = Math.ceil(page.total / GALLERY_PAGE_SIZE);
  const link = "rounded-md border-2 border-brand-green/60 px-4 py-1.5 text-sm font-semibold text-brand-green hover:bg-brand-green-soft";

  return (
    <main>
      <PageBanner title="Gallery" strapline="Moments that tell our story — culture, community and unforgettable experiences." />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <nav aria-label="Gallery categories" className="overflow-x-auto border-b border-gray-200">
          <ul className="flex gap-6 whitespace-nowrap text-sm font-semibold sm:gap-10">
            {[{ value: null, label: "All" }, ...GALLERY_CATEGORIES].map(({ value, label }) => (
              <li key={label}>
                <Link
                  href={galleryHref({ category: value })}
                  aria-current={value === query.category ? "page" : undefined}
                  className={`inline-block border-b-2 pb-3 ${
                    value === query.category
                      ? "border-brand-green text-brand-green"
                      : "border-transparent text-muted hover:text-brand-green"
                  }`}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {page.items.length > 0 ? (
          <>
            <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Photo albums">
              {page.items.map((gallery) => (
                <GalleryCard
                  key={gallery.id}
                  gallery={gallery}
                  src={gallery.cover?.thumb_key ?? gallery.cover?.storage_key ? mediaUrl((gallery.cover.thumb_key ?? gallery.cover.storage_key) as string) : null}
                  sizes={gallery.cover ? publicSizes(gallery.cover) : []}
                />
              ))}
            </ul>
            {pages > 1 ? (
              <nav aria-label="Pagination" className="mt-8 flex items-center justify-between">
                {query.page > 1 ? (
                  <Link href={galleryHref({ page: query.page - 1 }, query)} rel="prev" className={link}>
                    Previous
                  </Link>
                ) : (
                  <span />
                )}
                <p className="text-sm text-muted">
                  Page {query.page} of {pages}
                </p>
                {query.page < pages ? (
                  <Link href={galleryHref({ page: query.page + 1 }, query)} rel="next" className={link}>
                    Next
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            ) : null}
          </>
        ) : (
          <div className="mt-12 rounded-xl border border-dashed border-gray-300 p-10 text-center">
            <h2 className="text-lg font-bold">{query.category ? "No albums in this category yet" : "No albums yet"}</h2>
            <p className="mt-2 text-sm text-muted">Please check back soon.</p>
            {query.category ? (
              <Link href="/gallery" className={`mt-4 inline-block ${link}`}>
                See all albums
              </Link>
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
}
