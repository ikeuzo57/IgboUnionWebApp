import type { MediaImage } from "@/api/types";

// Wording and limits for the Images pages.
export const IMAGE_MAX_BYTES = 12 * 1024 * 1024;
export const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
export const IMAGE_PAGE_SIZE = 24;
export const SEARCH_PAGE_MAX = 500;

export const IMAGE_CONSENT =
  "Only use pictures you have permission to publish, especially of children. A picture is private until a page publishes it.";
export const DESCRIPTION_HELP = "Describe the picture in a few words, for people who cannot see it. Needed before it can be published.";

export const needsDescription = (image: MediaImage) => !image.decorative && !(image.alt_text ?? "").trim();

export const IMAGE_NOTICES: Record<string, { text: string; good: boolean }> = {
  uploaded: { text: "The picture was uploaded. Click the picture to mark where its subject is, and add a description.", good: true },
  saved: { text: "The picture was saved.", good: true },
  deleted: { text: "The picture was deleted.", good: true },
  inUse: { text: "That picture is in use by a page, so it was not deleted.", good: false },
  refused: { text: "That could not be saved. Check what was typed: plain text on one line, and a point on the picture.", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};

// What the person is told for each answer of the upload route.
export const UPLOAD_ERRORS: Record<number, string> = {
  401: "You were signed out. Sign in again and retry.",
  403: "You are not allowed to upload pictures.",
  409: "This upload may still be finishing, or was started with a different picture. Wait a moment and press Upload again; if it keeps failing, choose the picture again.",
  413: "That file is larger than 12 MB.",
  415: "That is not a JPEG, PNG or WebP picture.",
  422: "That file could not be used as a picture. It may be too large in pixels, damaged, or animated.",
  429: "Too many pictures were sent just now. Wait a few minutes and try again.",
  503: "Pictures cannot be processed right now. Please try again in a moment.",
};
export const UPLOAD_FAILED = "That could not be uploaded. Please try again.";
export const UPLOAD_TYPE = "That is not a JPEG, PNG or WebP picture.";
export const UPLOAD_SIZE = "That file is larger than 12 MB.";
