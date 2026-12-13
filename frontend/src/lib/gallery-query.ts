// Reads the visitor's choices from the address bar; anything unexpected falls back to a default.
import { GALLERY_CATEGORIES, type GalleryCategory } from "@/api/types";

export const GALLERY_PAGE_SIZE = 12;
const MAX_PAGE = 500;

export type GalleryQuery = { category: GalleryCategory | null; page: number };

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseGalleryQuery(raw: RawParams): GalleryQuery {
  const category = GALLERY_CATEGORIES.find((c) => c.value === first(raw.category))?.value ?? null;
  const page = Number.parseInt(first(raw.page) ?? "1", 10);
  return { category, page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1 };
}

export function galleryHref(changes: Partial<GalleryQuery>, base: GalleryQuery | null = null): string {
  const query = { ...(base ?? {}), ...changes } as Partial<GalleryQuery>;
  const params = new URLSearchParams();
  if (query.category) params.set("category", query.category);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `/gallery?${text}` : "/gallery";
}
