// Wording and limits for the Gallery Management pages.
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = "image/jpeg,image/png,image/webp";
export const SEARCH_PAGE_MAX = 500;

export const ALBUM_VIEWS = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "published", label: "Published" },
] as const;
export type AlbumView = (typeof ALBUM_VIEWS)[number]["value"];
export function albumViewFrom(value: string | undefined): AlbumView {
  return ALBUM_VIEWS.find((view) => view.value === value)?.value ?? "all";
}

export const STATUS_LABELS = { draft: "Draft", published: "Published" } as const;
export const STATUS_COLOURS = {
  draft: "bg-gray-100 text-muted",
  published: "bg-brand-green-soft text-brand-green-dark",
} as const;

export const PHOTO_CONSENT =
  "You are responsible for having permission to publish photos of people, especially children. Photos added to a published album are public at once, and a removed photo can stay in visitors' browsers for up to a day.";
export const PHOTO_DESCRIPTION_HELP = "Describe the photo in a few words, for people who cannot see it.";

export const ALBUM_NOTICES: Record<string, { text: string; good: boolean }> = {
  created: { text: "The album was created. It stays a draft until you publish it.", good: true },
  saved: { text: "The album was saved.", good: true },
  published: { text: "The album is published and now shows on the public Gallery.", good: true },
  unpublished: { text: "The album is no longer public. It is a draft again.", good: true },
  photoSaved: { text: "The photo was saved.", good: true },
  moved: { text: "The photo was moved.", good: true },
  removed: { text: "The photo was removed.", good: true },
  deleted: { text: "The album was deleted.", good: true },
  changed: { text: "Someone else changed this first, or it cannot be changed now. Nothing was changed; check the album below.", good: false },
  lastPhoto: { text: "The last photo of a published album cannot be removed. Unpublish the album first.", good: false },
  notReady: { text: "An album needs at least one photo, and a description for every photo, before it can be published.", good: false },
  refused: { text: "That could not be saved. Check what was typed: plain text on one line.", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};

export const ALBUM_ERRORS = {
  missing: "Please give the album a title.",
  category: "Choose a category.",
  title: "The title can be up to 200 characters.",
  changed: "Someone else changed this album first. Nothing was changed; open the album again.",
  refused: "That album could not be saved. Check what was typed.",
  failed: "That could not be saved. Please try again.",
} as const;

export const UPLOAD_ERRORS = {
  size: "That file is larger than 5 MB.",
  type: "That is not a JPEG, PNG or WebP picture.",
  description: "Please describe the photo.",
  bad: "That file could not be used as a picture.",
  full: "The album is full or was changed. Open it again.",
  storage: "Photos cannot be stored right now. Please try again later.",
  failed: "That could not be uploaded. Please try again.",
  signedOut: "You were signed out. Sign in again and retry.",
} as const;
