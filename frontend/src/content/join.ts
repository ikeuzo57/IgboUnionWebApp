// Wording for /join, the membership application. The prototype has no screen for this form,
// so the layout follows the Contact form; the privacy notice is a draft the executive
// committee must confirm before launch (docs/BACKLOG.md). Nothing here promises an email:
// none is sent yet.
import type { HeardAbout } from "@/api/types";

export const JOIN_STRAPLINE = "Tell us a little about yourself and we will review your application.";

export const HEARD_ABOUT_OPTIONS: { value: HeardAbout; label: string }[] = [
  { value: "member", label: "A friend or member" },
  { value: "event", label: "An event" },
  { value: "social_media", label: "Social media" },
  { value: "community_group", label: "A church or community group" },
  { value: "other", label: "Somewhere else" },
];

export const AGE_NOTE = "Open to individuals 18 years and above.";

export const PRIVACY_NOTICE: { heading: string; paragraphs: string[] } = {
  heading: "How we use your information",
  paragraphs: [
    "The Igbo Union of Saint Louis is a non-profit cultural organization. When you apply for membership we ask for your name, email address, phone number, whether you are single or married (because dues are different for single and married members), your birthday (the day and month only, never the year), your confirmation that you are 18 or older, and how you heard about us.",
    "We use this information only to review your application, to contact you about it, and to manage your membership if you are accepted. A small number of authorized Union officers can see applications. We do not sell your information or share it with advertisers.",
    "We do not ask for payment details, passwords, your home address or government identification on this form. If your application is not accepted or you withdraw it, we keep your details only as long as needed for our records, and then delete them.",
  ],
};

export const SENT_MESSAGE =
  "Thank you. Your application has been received. You will be asked to come in person to a monthly meeting to meet the Treasurer or Financial Secretary, and a Union officer will contact you.";

export const MARITAL_OPTIONS = [
  { value: "single", label: "Single" },
  { value: "married", label: "Married" },
] as const;

export const MARITAL_LABELS = { single: "Single", married: "Married" } as const;

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

// The days in each month, with February's 29th allowed: a birthday on a leap day is real.
export const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
