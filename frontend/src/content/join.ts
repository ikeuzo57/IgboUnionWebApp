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
    "The Igbo Union of Saint Louis is a non-profit cultural organization. When you apply for membership we ask for your name, email address, phone number, date of birth (to confirm you are 18 or older) and how you heard about us.",
    "We use this information only to review your application, to contact you about it, and to manage your membership if you are accepted. A small number of authorized Union officers can see applications. We do not sell your information or share it with advertisers.",
    "We do not ask for payment details, passwords, your home address or government identification on this form. If your application is not accepted or you withdraw it, we keep your details only as long as needed for our records, and then delete them.",
  ],
};

export const SENT_MESSAGE = "Thank you. Your application has been received. A Union officer will review it and contact you.";
