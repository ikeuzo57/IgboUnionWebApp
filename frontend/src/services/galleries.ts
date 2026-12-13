import { cache } from "react";

import type { GalleryDetail, GalleryPage } from "@/api/types";
import { GALLERY_PAGE_SIZE, type GalleryQuery } from "@/lib/gallery-query";
import { ApiError, get } from "@/services/api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listGalleries(query: GalleryQuery): Promise<GalleryPage> {
  const params = new URLSearchParams({
    limit: String(GALLERY_PAGE_SIZE),
    offset: String((query.page - 1) * GALLERY_PAGE_SIZE),
  });
  if (query.category) params.set("category", query.category);
  const page = await get<GalleryPage>("/galleries", params);
  if (!page) throw new ApiError(404);
  return page;
}

// Cached for one request, so the page and its metadata share a single call.
export const getGallery = cache(async (id: string): Promise<GalleryDetail | null> => {
  // Anything that is not an id cannot be an album; skip the round trip.
  if (!UUID.test(id)) return null;
  return get<GalleryDetail>(`/galleries/${id}`);
});
