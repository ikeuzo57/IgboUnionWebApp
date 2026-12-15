// Wording for /contact. The prototype's address, email, phone and office hours are blurry
// placeholders, so nothing is shown until the owner supplies the real values: set a field
// below and it appears on the page. No map is shown for the same reason (it needs the real
// address; a static image with a link out keeps third-party scripts off the site).

export const CONTACT_STRAPLINE = "We'd love to hear from you. Get in touch with us.";

export const CONTACT_DETAILS: { address: string | null; email: string | null; phone: string | null; hours: string | null } = {
  address: null,
  email: null,
  phone: null,
  hours: null,
};

export const SENT_MESSAGE = "Thank you. Your message has been sent.";
