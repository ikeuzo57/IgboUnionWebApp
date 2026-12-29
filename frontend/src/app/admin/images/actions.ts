"use server";

import { redirect } from "next/navigation";

import { MEDIA_ALT_MAX } from "@/api/types";
import { UUID_SHAPE } from "@/lib/portal";
import { deleteImage, updateImage, type ImageChanges } from "@/services/admin-images";

const SECTION = "/admin/images";
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const LINE_BREAK = /[\r\n\t]/;

// A percentage typed or sent by the focal point picker, as a fraction of the picture, or null.
function fraction(value: string): number | null {
  const percent = Number(value);
  return value !== "" && Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent / 100 : null;
}

export async function saveImage(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const page = `${SECTION}/${id}`;
  const alt = text(form, "alt_text");
  const decorative = form.get("decorative") === "on";
  const x = fraction(text(form, "focal_x"));
  const y = fraction(text(form, "focal_y"));
  if (alt.length > MEDIA_ALT_MAX || LINE_BREAK.test(alt) || x === null || y === null) redirect(`${page}?notice=refused`);
  // A picture that only decorates has no description.
  const changes: ImageChanges = { decorative, alt_text: decorative ? null : alt || null, focal_x: x, focal_y: y };
  const status = await updateImage(id, changes).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  if (status === 404) redirect(SECTION);
  if (status === 200) redirect(`${page}?notice=saved`);
  redirect(`${page}?notice=${status === 422 ? "refused" : "failed"}`);
}

export async function removeImage(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const page = `${SECTION}/${id}`;
  const status = await deleteImage(id).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  if (status === 204 || status === 404) redirect(`${SECTION}?notice=deleted`);
  redirect(`${page}?notice=${status === 409 ? "inUse" : "failed"}`);
}
