import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { ImageTile } from "@/components/media/ImageTile";
import { ImageUploader } from "@/components/media/ImageUploader";
import { IMAGE_NOTICES, IMAGE_PAGE_SIZE, SEARCH_PAGE_MAX } from "@/content/admin-images";
import { LIBRARY_PURPOSES, SLOTS, libraryPurposeFrom } from "@/content/media-slots";
import { noticeFor } from "@/lib/notices";
import { canOpen, pageFrom } from "@/lib/portal";
import { listImages } from "@/services/admin-images";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Images | Igbo Union of Saint Louis" };

const SECTION = "/admin/images";

function url(purpose: string | null, page = 1): string {
  const params = new URLSearchParams();
  if (purpose) params.set("purpose", purpose);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${SECTION}?${query}` : SECTION;
}

type Query = { purpose?: string; page?: string; notice?: string };

export default async function AdminImagesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const purpose = libraryPurposeFrom(query.purpose);
  const page = Math.min(pageFrom(query.page), SEARCH_PAGE_MAX);
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const images = await listImages(purpose, page);
  if (!images) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const notice = noticeFor(IMAGE_NOTICES, query.notice);
  const pages = Math.max(1, Math.ceil(images.total / IMAGE_PAGE_SIZE));
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Images" intro="Pictures for the public site. Each is checked, cleaned of location and camera details, and made in the sizes its use needs. A picture stays private until a page publishes it.">
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mb-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      {me.permissions.includes("content.manage") ? <ImageUploader purpose={purpose} /> : null}
      <nav aria-label="Filter by use" className="mt-6 flex flex-wrap gap-2">
        {[{ value: null, label: "All" }, ...LIBRARY_PURPOSES.map((value) => ({ value, label: SLOTS[value].label }))].map((item) => (
          <Link
            key={item.value ?? "all"}
            href={url(item.value)}
            prefetch={false}
            aria-current={item.value === purpose ? "true" : undefined}
            className={`rounded-full border px-4 py-1 text-sm font-semibold ${item.value === purpose ? "border-brand-green bg-brand-green text-white" : "border-gray-300 text-muted"}`}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {images.items.length === 0 ? (
        <p className="mt-6 text-muted">No pictures to show.</p>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {images.items.map((image) => (
            <ImageTile key={image.id} image={image} />
          ))}
        </ul>
      )}
      {pages > 1 || page > 1 ? (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={url(purpose, Math.min(page - 1, pages))} prefetch={false} className="font-semibold text-brand-green underline">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={url(purpose, page + 1)} prefetch={false} className="font-semibold text-brand-green underline">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </PortalShell>
  );
}
