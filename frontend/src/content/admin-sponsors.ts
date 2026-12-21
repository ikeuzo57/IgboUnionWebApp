// Wording for the Advertising & Sponsors pages.
export const SPONSOR_NOTICES: Record<string, { text: string; good: boolean }> = {
  created: { text: "Saved, but not shown yet. Publish it to put it on the Home page.", good: true },
  saved: { text: "Changes saved.", good: true },
  published: { text: "Published. It shows on the Home page while its dates allow.", good: true },
  hidden: { text: "Hidden. It no longer shows on the Home page.", good: true },
  noLogo: { text: "The sponsor was saved, but the logo was not changed. Try the logo again.", good: false },
  badLogo: { text: "The sponsor was saved, but that file could not be used. Choose a JPEG, PNG or WebP logo.", good: false },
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
  logoSize: "Logos must be 5 MB or smaller.",
  logoAgain: "Choose the logo again before saving.",
};

export const LOGO_MAX_BYTES = 5 * 1024 * 1024;
export const LOGO_TYPES = "image/jpeg,image/png,image/webp";
export const LOGO_TIP = "Best: a square or wide logo on a plain or transparent background, at least 400 pixels wide.";
export const LOGO_CONSENT = "Only use a logo the business has agreed you may show.";

export const SPONSOR_LIMITS = { name: 100, tagline: 150, website_url: 300 } as const;
export const SPONSOR_ORDER_RANGE = { min: 1, max: 999 } as const;
