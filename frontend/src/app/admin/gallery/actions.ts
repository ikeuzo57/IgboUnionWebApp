"use server";

import { redirect } from "next/navigation";

import { ALBUM_TITLE_MAX, GALLERY_CATEGORIES, PHOTO_ALT_MAX, PHOTO_CAPTION_MAX } from "@/api/types";
import { ALBUM_ERRORS, PHOTO_MAX_BYTES, UPLOAD_ERRORS } from "@/content/admin-gallery";
import { UUID_SHAPE } from "@/lib/portal";
import { changeAlbum, changePhoto, createAlbum, updateAlbum, uploadPhoto } from "@/services/admin-gallery";

const SECTION = "/admin/gallery";
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const LINE_BREAK = /[\r\n]/;

export type AlbumFormValues = { title: string; category: string; event_id: string };
export type AlbumFormState = { error?: string; values?: AlbumFormValues };

// Saves a new album, or the changes to the one named by "id". What was typed comes back with any
// error, so nothing has to be typed twice.
export async function saveAlbum(_previous: AlbumFormState, form: FormData): Promise<AlbumFormState> {
  const id = text(form, "id");
  if (id && !UUID_SHAPE.test(id)) redirect(SECTION);
  const values: AlbumFormValues = { title: text(form, "title"), category: text(form, "category"), event_id: text(form, "event_id") };
  const refuse = (error: string): AlbumFormState => ({ error, values });
  if (!values.title) return refuse(ALBUM_ERRORS.missing);
  if (values.title.length > ALBUM_TITLE_MAX) return refuse(ALBUM_ERRORS.title);
  if (!GALLERY_CATEGORIES.some((category) => category.value === values.category)) return refuse(ALBUM_ERRORS.category);
  if (values.event_id && !UUID_SHAPE.test(values.event_id)) return refuse(ALBUM_ERRORS.refused);
  const body = { title: values.title, category: values.category, event_id: values.event_id || null };
  const unreachable = { status: 503, data: null };
  const { status, data } = await (id ? updateAlbum(id, { ...body, version: text(form, "version") }) : createAlbum(body)).catch(() => unreachable);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(id ? `${SECTION}/${id}` : `${SECTION}/new`)}`);
  if (status === 409) return refuse(ALBUM_ERRORS.changed);
  if (status === 422 || status === 413) return refuse(ALBUM_ERRORS.refused);
  if (!data) return refuse(ALBUM_ERRORS.failed);
  redirect(`${SECTION}/${data.id}?notice=${id ? "saved" : "created"}`);
}

async function act(action: "publish" | "unpublish" | "delete", form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const page = `${SECTION}/${id}`;
  const status = await changeAlbum(id, action, text(form, "version")).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  if (status === 200 && action === "delete") redirect(`${SECTION}?notice=deleted`);
  if (status === 200) redirect(`${page}?notice=${action === "publish" ? "published" : "unpublished"}`);
  redirect(`${page}?notice=${status === 409 ? "changed" : status === 422 ? "notReady" : "failed"}`);
}

export async function publishAlbum(form: FormData): Promise<void> {
  await act("publish", form);
}

export async function unpublishAlbum(form: FormData): Promise<void> {
  await act("unpublish", form);
}

export async function deleteAlbum(form: FormData): Promise<void> {
  await act("delete", form);
}

export type UploadResult = { ok: true } | { ok: false; error: string };

// One photo at a time, so a failed file does not lose the others and each stays under the size
// limit. Called from the upload form, which shows the result for each file.
export async function uploadAlbumPhoto(form: FormData): Promise<UploadResult> {
  const id = text(form, "id");
  const alt = text(form, "alt_text");
  const caption = text(form, "caption");
  const file = form.get("photo");
  if (!UUID_SHAPE.test(id) || !(file instanceof File) || file.size === 0) return { ok: false, error: UPLOAD_ERRORS.failed };
  if (!alt || alt.length > PHOTO_ALT_MAX || LINE_BREAK.test(alt)) return { ok: false, error: UPLOAD_ERRORS.description };
  if (caption.length > PHOTO_CAPTION_MAX || LINE_BREAK.test(caption)) return { ok: false, error: UPLOAD_ERRORS.failed };
  if (file.size > PHOTO_MAX_BYTES) return { ok: false, error: UPLOAD_ERRORS.size };
  const { status } = await uploadPhoto(id, alt, caption, file).catch(() => ({ status: 503 }));
  if (status === 201) return { ok: true };
  if (status === 401) return { ok: false, error: UPLOAD_ERRORS.signedOut };
  if (status === 409) return { ok: false, error: UPLOAD_ERRORS.full };
  if (status === 422 || status === 413) return { ok: false, error: UPLOAD_ERRORS.bad };
  if (status === 503) return { ok: false, error: UPLOAD_ERRORS.storage };
  return { ok: false, error: UPLOAD_ERRORS.failed };
}

async function photoAct(action: "update" | "move" | "delete", form: FormData, done: string, body?: unknown, refused = "refused"): Promise<void> {
  const id = text(form, "id");
  const photo = text(form, "photo");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const page = `${SECTION}/${id}`;
  if (!UUID_SHAPE.test(photo)) redirect(`${page}?notice=refused`);
  const status = await changePhoto(id, photo, action, body).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  if (status === 200 || status === 204) redirect(`${page}?notice=${done}`);
  redirect(`${page}?notice=${status === 409 ? "changed" : status === 422 ? refused : "failed"}`);
}

export async function updatePhoto(form: FormData): Promise<void> {
  const alt_text = text(form, "alt_text");
  const caption = text(form, "caption");
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  if (!alt_text || alt_text.length > PHOTO_ALT_MAX || caption.length > PHOTO_CAPTION_MAX || LINE_BREAK.test(alt_text) || LINE_BREAK.test(caption)) redirect(`${SECTION}/${id}?notice=refused`);
  await photoAct("update", form, "photoSaved", { alt_text, caption: caption || null });
}

export async function movePhoto(form: FormData): Promise<void> {
  const direction = text(form, "direction");
  if (direction !== "up" && direction !== "down") redirect(SECTION);
  await photoAct("move", form, "moved", { direction });
}

export async function removePhoto(form: FormData): Promise<void> {
  // The API refuses (422) to remove the last photo of a published album.
  await photoAct("delete", form, "removed", undefined, "lastPhoto");
}
