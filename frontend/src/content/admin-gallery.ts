// Wording and limits for the Gallery Management pages.
export const PHOTO_MAX_BYTES = 12 * 1024 * 1024;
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
export const PHOTO_DESCRIPTION_HELP = "Describe the photo in a few words, for people who cannot see it. Left empty, the album's title is used.";
export const PHOTO_NOTE = "Photos are saved at once, not with Save Changes: save any album details first.";

export const ALBUM_NOTICES: Record<string, { text: string; good: boolean }> = {
  created: { text: "The album was created. It stays a draft until you publish it.", good: true },
  saved: { text: "The album was saved.", good: true },
  published: { text: "The album is published and now shows on the public Gallery.", good: true },
  unpublished: { text: "The album is no longer public. It is a draft again.", good: true },
  copiesRemoved: { text: "The public copies of this album's photos were removed.", good: true },
  photoSaved: { text: "The photo was saved.", good: true },
  photoAdded: { text: "The photo was added to the album.", good: true },
  photoNotAdded: { text: "That photo could not be added. It may already be in the album, or the album is full or was changed. Check below.", good: false },
  moved: { text: "The photo was moved.", good: true },
  removed: { text: "The photo was removed.", good: true },
  deleted: { text: "The album was deleted.", good: true },
  changed: { text: "Someone else changed this first, or it cannot be changed now. Nothing was changed; check the album below.", good: false },
  lastPhoto: { text: "The last photo of a published album cannot be removed. Unpublish the album first.", good: false },
  notReady: { text: "An album needs at least one photo before it can be published.", good: false },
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

export const STEP_ERRORS = {
  signedOut: "You were signed out. Sign in again and press the button again; it carries on where it stopped.",
  changed: "Someone else changed this album first, or a photo changed while it was being published or taken down. Nothing is half public; reload the page, and press the button there if it still offers one.",
  notReady: "An album needs at least one photo before it can be published.",
  filesLeft: "The album is down, but storage would not delete some of its public files. They are named in the Audit Log (media.unpublish_incomplete); ask the technical team to remove them.",
  storage: "Storage did not accept the photos. Check that the public `media-public` bucket exists and that the API has its Supabase settings, then press the button again; it carries on where it stopped.",
  failed: "That could not be done. Please try again; it carries on where it stopped.",
} as const;

export const UPLOAD_ERRORS = {
  size: "That file is larger than 12 MB.",
  gone: "That photo is not available any more.",
  type: "That is not a JPEG, PNG or WebP picture.",
  description: "Please describe the photo.",
  bad: "That file could not be used as a picture.",
  full: "The album is full or was changed. Open it again.",
  storage: "Photos cannot be stored right now. Please try again later.",
  failed: "That could not be uploaded. Please try again.",
  signedOut: "You were signed out. Sign in again and retry.",
} as const;
