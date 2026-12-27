import type { AdminAlbumDetail, AdminAlbumPage, AlbumSaved, EventChoices, PhotoSaved } from "@/api/types";
import type { AlbumView } from "@/content/admin-gallery";
import { PAGE_SIZE, UUID_SHAPE } from "@/lib/portal";

import { get, post, postFor, upload } from "./api";
import { accessToken } from "./session";

export async function listAlbums(view: AlbumView, page: number): Promise<AdminAlbumPage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ status: view, limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
  return get<AdminAlbumPage>("/admin/galleries", params, token);
}

export async function getAlbum(id: string): Promise<AdminAlbumDetail | null> {
  const token = await accessToken();
  if (!token || !UUID_SHAPE.test(id)) return null;
  return get<AdminAlbumDetail>(`/admin/galleries/${id}`, undefined, token);
}

export async function listEventChoices(): Promise<EventChoices | null> {
  const token = await accessToken();
  return token ? get<EventChoices>("/admin/galleries/events", undefined, token) : null;
}

// Each change returns the API's status code (and, when it is needed, what came back), or 401 when
// there is no session to act with.
type Saved = { status: number; data: AlbumSaved | null };
export type AlbumBody = { title: string; category: string; event_id: string | null };

export async function createAlbum(body: AlbumBody): Promise<Saved> {
  const token = await accessToken();
  return token ? postFor<AlbumSaved>("/admin/galleries", token, body) : { status: 401, data: null };
}

export async function updateAlbum(id: string, body: AlbumBody & { version: string }): Promise<Saved> {
  const token = await accessToken();
  if (!token) return { status: 401, data: null };
  return UUID_SHAPE.test(id) ? postFor<AlbumSaved>(`/admin/galleries/${id}`, token, body) : { status: 404, data: null };
}

export async function changeAlbum(id: string, action: "publish" | "unpublish" | "delete", version: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/galleries/${id}/${action}`, token, { version });
}

export async function uploadPhoto(id: string, alt: string, caption: string, file: Blob): Promise<{ status: number; data: PhotoSaved | null }> {
  const token = await accessToken();
  if (!token) return { status: 401, data: null };
  if (!UUID_SHAPE.test(id)) return { status: 404, data: null };
  const params = new URLSearchParams({ alt_text: alt });
  if (caption) params.set("caption", caption);
  return upload<PhotoSaved>(`/admin/galleries/${id}/photos?${params}`, token, file);
}

export async function changePhoto(id: string, photoId: string, action: "update" | "move" | "delete", body?: unknown): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id) || !UUID_SHAPE.test(photoId)) return 404;
  const path = action === "update" ? "" : `/${action}`;
  return post(`/admin/galleries/${id}/photos/${photoId}${path}`, token, body);
}
