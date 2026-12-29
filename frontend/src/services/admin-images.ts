import type { MediaImage, MediaImagePage, MediaPurpose } from "@/api/types";
import { IMAGE_MAX_BYTES, IMAGE_PAGE_SIZE } from "@/content/admin-images";
import { UUID_SHAPE } from "@/lib/portal";

import { get, getBytes, post, postFor, sendPicture } from "./api";
import { accessToken, getMe } from "./session";

const BASE = "/media/images";
const SIZE_CAP = 16 * 1024 * 1024;

export async function listImages(purpose: MediaPurpose | null, page: number): Promise<MediaImagePage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ limit: String(IMAGE_PAGE_SIZE), offset: String((page - 1) * IMAGE_PAGE_SIZE) });
  if (purpose) params.set("purpose", purpose);
  return get<MediaImagePage>(BASE, params, token);
}

export async function getImage(id: string): Promise<MediaImage | null> {
  const token = await accessToken();
  if (!token || !UUID_SHAPE.test(id)) return null;
  return get<MediaImage>(`${BASE}/${id}`, undefined, token);
}

export type ImageChanges = { alt_text?: string | null; decorative?: boolean; focal_x?: number; focal_y?: number };

// Each change returns the API's status code, or 401 when there is no session to act with.
export async function updateImage(id: string, body: ImageChanges): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return (await postFor<MediaImage>(`${BASE}/${id}`, token, body)).status;
}

export async function deleteImage(id: string): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`${BASE}/${id}/delete`, token);
}

// One stored size, for the preview address. Nothing about the file is kept here.
export async function readSize(id: string, variant: string): Promise<{ status: number; type: string | null; data: ArrayBuffer | null }> {
  const token = await accessToken();
  if (!token) return { status: 401, type: null, data: null };
  if (!UUID_SHAPE.test(id) || !UUID_SHAPE.test(variant)) return { status: 404, type: null, data: null };
  return getBytes(`${BASE}/${id}/variants/${variant}`, token, SIZE_CAP);
}

// Whether the person signed in may upload at all, asked of FastAPI (which checks the token) before a
// picture is read, so a request with a made-up sign-in cookie costs almost nothing.
export async function mayUpload(): Promise<boolean> {
  const me = await getMe();
  return !!me && me.permissions.includes("content.manage") && (me.mfa_verified || !me.mfa_required);
}

export async function uploadImage(purpose: MediaPurpose, file: ArrayBuffer, retryKey: string): Promise<{ status: number; data: MediaImage | null }> {
  const token = await accessToken();
  if (!token) return { status: 401, data: null };
  if (file.byteLength === 0 || file.byteLength > IMAGE_MAX_BYTES) return { status: file.byteLength === 0 ? 422 : 413, data: null };
  return sendPicture<MediaImage>(`${BASE}?${new URLSearchParams({ purpose })}`, token, file, retryKey);
}
