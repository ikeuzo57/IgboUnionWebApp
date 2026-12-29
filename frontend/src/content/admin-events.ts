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
  pictureSet: { text: "Picture saved. It is on the public site once the event is published.", good: true },
  pictureRemoved: { text: "Picture removed.", good: true },
  pictureGone: { text: "That picture is not available. Choose another.", good: false },
  needsDescription: { text: "The picture needs a description before the event can go on the public site. Add one on the picture's page.", good: false },
  noStorage: { text: "Nothing was changed: the picture could not be copied to or from storage. Check that the public `media-public` bucket exists and that the API has its Supabase settings, then try again.", good: false },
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
};

export const EVENT_LIMITS = { title: 200, location: 200, description: 5000 } as const;

export const PHOTO_CONSENT = "Only use pictures you have permission to publish, especially of children.";
export const PICTURE_SIZE_TIP = "Best size: 1280 pixels wide or more, landscape. Click the faces on the picture's page so each frame trims around them.";
export const PICTURE_NOTE = "Pictures are saved at once, not with Save Changes: save any text changes first.";
export const OLD_PICTURE_NOTE = "This picture was added the old way and may look soft on small frames. Choosing a new picture replaces it.";
