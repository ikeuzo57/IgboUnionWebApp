import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { MEDIA_ALT_MAX } from "@/api/types";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { FIELD } from "@/components/auth/AuthCard";
import { FocalPointPicker } from "@/components/media/FocalPointPicker";
import { previewSizes } from "@/components/media/ImageTile";
import { DESCRIPTION_HELP, IMAGE_NOTICES, needsDescription } from "@/content/admin-images";
import { SLOTS, isTooSmall } from "@/content/media-slots";
import { noticeFor } from "@/lib/notices";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { getImage } from "@/services/admin-images";
import { portalUser } from "@/services/portal";

import { removeImage, saveImage } from "../actions";

export const metadata: Metadata = { title: "Picture | Igbo Union of Saint Louis" };

const SECTION = "/admin/images";
const DANGER = "rounded-md bg-brand-red px-4 py-2 font-semibold text-white";
const kilobytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

export default async function AdminImagePage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const me = await portalUser(`${SECTION}/${id}`);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const image = await getImage(id);
  if (!image || image.status !== "ready" || !image.width || !image.height) notFound();
  const notice = noticeFor(IMAGE_NOTICES, (await searchParams).notice);
  const slot = SLOTS[image.purpose];
  const change = image.can_change;
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title={slot.label} intro={`${image.width} × ${image.height} pixels, added ${image.created_at.slice(0, 10)}`}>
      <p className="text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to Images
        </Link>
      </p>
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mt-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      {isTooSmall(image.purpose, image.width) ? (
        <p role="note" className="mt-4 rounded-md bg-brand-gold-soft p-3 text-sm text-brand-gold-dark">
          This picture is {image.width} pixels wide. For {slot.label.toLowerCase()} it looks best at {slot.recommendedWidth} or more, so it may look soft on large screens. It is never enlarged.
        </p>
      ) : null}
      {needsDescription(image) ? (
        <p role="note" className="mt-4 rounded-md bg-brand-gold-soft p-3 text-sm text-brand-gold-dark">
          This picture needs a description, or to be marked as decorative, before it can be published.
        </p>
      ) : null}
      <form action={saveImage} className="mt-6 space-y-6 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
        <input type="hidden" name="id" value={image.id} />
        <FocalPointPicker purpose={image.purpose} sizes={previewSizes(image)} width={image.width} height={image.height} alt={image.alt_text ?? slot.label} initial={{ x: image.focal_x, y: image.focal_y }} disabled={!change} />
        <div>
          <label className="block font-semibold">
            Description
            <input name="alt_text" defaultValue={image.alt_text ?? ""} maxLength={MEDIA_ALT_MAX} disabled={!change} className={FIELD} />
            <span className="block text-xs font-normal text-muted">{DESCRIPTION_HELP}</span>
          </label>
          <label className="mt-3 flex items-center gap-2 font-semibold">
            <input type="checkbox" name="decorative" defaultChecked={image.decorative} disabled={!change} />
            This picture only decorates the page (no description needed)
          </label>
        </div>
        {change ? (
          <button type="submit" className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
            Save Changes
          </button>
        ) : (
          <p className="text-muted">You can look at this picture but not change it.</p>
        )}
      </form>
      <section aria-labelledby="sizes" className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
        <h2 id="sizes" className="font-bold">
          Sizes made
        </h2>
        <ul className="mt-2 divide-y divide-gray-100">
          {image.variants.map((size) => (
            <li key={size.id} className="flex justify-between py-1">
              <span>
                {size.width} × {size.height} pixels
              </span>
              <span className="text-muted">{kilobytes(size.bytes)}</span>
            </li>
          ))}
        </ul>
      </section>
      {change ? (
        <section aria-labelledby="remove" className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
          <h2 id="remove" className="font-bold">
            Delete this picture
          </h2>
          <p className="mt-1 text-muted">Only a picture that no page uses can be deleted. This cannot be undone.</p>
          <form action={removeImage} className="mt-3">
            <input type="hidden" name="id" value={image.id} />
            <button type="submit" className={DANGER}>
              Delete Picture
            </button>
          </form>
        </section>
      ) : null}
    </PortalShell>
  );
}
