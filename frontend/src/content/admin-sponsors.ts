// Wording for the Advertising & Sponsors pages.
export const SPONSOR_NOTICES: Record<string, { text: string; good: boolean }> = {
  created: { text: "Saved, but not shown yet. Publish it to put it on the Home page.", good: true },
  saved: { text: "Changes saved.", good: true },
  published: { text: "Published. It shows on the Home page while its dates allow.", good: true },
  hidden: { text: "Hidden. It no longer shows on the Home page.", good: true },
  logoSet: { text: "Logo saved. It is on the public site once the sponsor is published.", good: true },
  logoRemoved: { text: "Logo removed.", good: true },
  logoGone: { text: "That logo is not available. Choose another.", good: false },
  noStorage: { text: "Nothing was changed: the logo could not be copied to or from storage. Check that the public `media-public` bucket exists and that the API has its Supabase settings, then try again.", good: false },
  changed: { text: "Someone else changed this first. Nothing was changed; check it below.", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};

export const SPONSOR_ERRORS = {
  missing: "Give the business a name.",
  address: "The website must be a web address starting with https://",
  order: "The last day cannot be before the first.",
  position: "The position must be a number from 1 to 999.",
  refused: "Some of that could not be saved. Check the lengths, the website address and the dates, and type plain text.",
  changed: "Someone else changed this while you were editing. Copy your text, then reload the page.",
  failed: "That could not be saved. Please try again.",
};

export const LOGO_TIP = "Best: a square or wide logo on a plain or transparent background (PNG keeps it), 640 pixels wide or more. SVG files are not accepted: save them as PNG first.";
export const LOGO_CONSENT = "Only use a logo you have permission to show.";
export const LOGO_NOTE = "A logo is saved at once, not with Save Changes: save any text changes first.";
export const OLD_LOGO_NOTE = "This logo was added the old way and may look soft. Choosing a new logo replaces it.";

export const SPONSOR_LIMITS = { name: 100, tagline: 150, website_url: 300 } as const;
export const SPONSOR_ORDER_RANGE = { min: 1, max: 999 } as const;
