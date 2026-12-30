import type { Dashboard, GalleryPage } from "@/api/types";
import type { Range } from "@/lib/dashboard";

import { get } from "./api";
import { accessToken } from "./session";

// The dashboard's totals, asked of FastAPI as the signed-in officer. null when the session is not
// accepted; a refusal or an outage throws, and the page says it could not load.
export async function getDashboard(range: Range): Promise<Dashboard | null> {
  const token = await accessToken();
  if (!token) return null;
  return get<Dashboard>("/admin/dashboard", new URLSearchParams({ from: range.start, to: range.end }), token);
}

// The covers of the newest published albums, for Gallery Highlights (public data).
export async function latestAlbums(limit: number): Promise<GalleryPage["items"]> {
  const page = await get<GalleryPage>("/galleries", new URLSearchParams({ limit: String(limit) })).catch(() => null);
  return page?.items ?? [];
}
