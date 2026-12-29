"use server";

import { redirect } from "next/navigation";

import { ALBUM_TITLE_MAX, GALLERY_CATEGORIES, PHOTO_ALT_MAX, PHOTO_CAPTION_MAX } from "@/api/types";
import { ALBUM_ERRORS, STEP_ERRORS, UPLOAD_ERRORS } from "@/content/admin-gallery";
import { UUID_SHAPE } from "@/lib/portal";
import { addPhoto, changeAlbum, changePhoto, createAlbum, stepAlbum, updateAlbum } from "@/services/admin-gallery";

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

export async function deleteAlbum(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const page = `${SECTION}/${id}`;
  const status = await changeAlbum(id, "delete", text(form, "version")).catch(() => 503);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(page)}`);
  if (status === 200) redirect(`${SECTION}?notice=deleted`);
  redirect(`${page}?notice=${status === 409 ? "changed" : "failed"}`);
}

// What one step of publishing or taking down an album answered. The page calls again until done.
export type StepOutcome = { ok: true; done: boolean; remaining: number; total: number; version: string | null; filesLeft: number } | { ok: false; error: string };

async function step(action: "publish" | "unpublish" | "withdraw", form: FormData): Promise<StepOutcome> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) return { ok: false, error: STEP_ERRORS.failed };
  const { status, data } = await stepAlbum(id, action, text(form, "version")).catch(() => ({ status: 503, data: null }));
  if (data) return { ok: true, done: data.done, remaining: data.remaining, total: data.total, version: data.version, filesLeft: data.files_left };
  if (status === 401) return { ok: false, error: STEP_ERRORS.signedOut };
  if (status === 409) return { ok: false, error: STEP_ERRORS.changed };
  if (status === 422) return { ok: false, error: STEP_ERRORS.notReady };
  if (status === 503) return { ok: false, error: STEP_ERRORS.storage };
  return { ok: false, error: STEP_ERRORS.failed };
}

export async function publishStep(form: FormData): Promise<StepOutcome> {
  return step("publish", form);
}

export async function unpublishStep(form: FormData): Promise<StepOutcome> {
  return step("unpublish", form);
}

export async function withdrawStep(form: FormData): Promise<StepOutcome> {
  return step("withdraw", form);
}

export type AddResult = { ok: true } | { ok: false; error: string };

// A photo already uploaded to the library goes into the album. Called once for each photo of an
// upload, and by the "use this photo" buttons.
export async function addAlbumPhoto(form: FormData): Promise<AddResult> {
  const id = text(form, "id");
  const asset = text(form, "asset");
  if (!UUID_SHAPE.test(id) || !UUID_SHAPE.test(asset)) return { ok: false, error: UPLOAD_ERRORS.failed };
  const { status } = await addPhoto(id, asset, null).catch(() => ({ status: 503 }));
  if (status === 201) return { ok: true };
  if (status === 401) return { ok: false, error: UPLOAD_ERRORS.signedOut };
  if (status === 409) return { ok: false, error: UPLOAD_ERRORS.full };
  if (status === 404) return { ok: false, error: UPLOAD_ERRORS.gone };
  if (status === 503) return { ok: false, error: UPLOAD_ERRORS.storage };
  return { ok: false, error: UPLOAD_ERRORS.failed };
}

export async function useLibraryPhoto(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (!UUID_SHAPE.test(id)) redirect(SECTION);
  const result = await addAlbumPhoto(form);
  redirect(`${SECTION}/${id}?notice=${result.ok ? "photoAdded" : "photoNotAdded"}`);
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
  // A description may be left empty: the public page then describes the photo by the album's title.
  if (alt_text.length > PHOTO_ALT_MAX || caption.length > PHOTO_CAPTION_MAX || LINE_BREAK.test(alt_text) || LINE_BREAK.test(caption)) redirect(`${SECTION}/${id}?notice=refused`);
  await photoAct("update", form, "photoSaved", { alt_text: alt_text || null, caption: caption || null });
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
