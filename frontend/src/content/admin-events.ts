// Wording for Events Management.
import type { EventStatus } from "@/api/types";

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  draft: "Draft",
  published: "Published",
  cancelled: "Cancelled",
  completed: "Completed",
};

export const EVENT_STATUS_COLOURS: Record<EventStatus, string> = {
  draft: "bg-brand-gold-soft text-brand-gold-dark",
  published: "bg-brand-green-soft text-brand-green-dark",
  cancelled: "bg-brand-red-soft text-brand-red",
  completed: "bg-gray-100 text-muted",
};

export const EVENT_NOTICES: Record<string, { text: string; good: boolean }> = {
  created: { text: "Draft saved. Publish it to put it on the public site.", good: true },
  saved: { text: "Changes saved.", good: true },
  published: { text: "Published. It is now on the public site.", good: true },
  cancelled: { text: "Cancelled. It is no longer on the public site.", good: true },
  deleted: { text: "Draft deleted.", good: true },
  noPicture: { text: "The event was saved, but the picture was not changed. Try the picture again.", good: false },
  badPicture: { text: "The event was saved, but that file could not be used. Choose a JPEG, PNG or WebP picture.", good: false },
  changed: { text: "Someone else changed this event first. Nothing was changed; check it below.", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};

export const EVENT_ERRORS = {
  missing: "Fill in the title, location, description, start and end.",
  time: "Check the dates and times. An hour skipped when the clocks go forward cannot be used.",
  order: "The event cannot end before it starts.",
  refused: "Some of that could not be saved. Check the lengths and dates, and type plain text.",
  changed: "Someone else changed this event while you were editing. Copy your text, then reload the page.",
  failed: "That could not be saved. Please try again.",
  pictureSize: "Pictures must be 5 MB or smaller.",
  pictureAgain: "Choose the picture again before saving.",
};

export const EVENT_LIMITS = { title: 200, location: 200, description: 5000 } as const;

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
export const PHOTO_CONSENT = "Only use pictures you have permission to publish, especially of children.";
export const PICTURE_SIZE_TIP = "Best size: 1200 × 900 pixels (landscape), with faces and wording near the middle. Edges are trimmed to fit each frame.";
