// Wording for the sign-in pages.
export const LOGIN_FIELD_ERROR = "Enter your email address and password.";
// The same answer whether the address is unknown or the password is wrong, so the form cannot
// be used to find out who has an account.
export const LOGIN_REFUSED = "That email address and password do not match. Please try again.";
export const LOGIN_BUSY = "Too many attempts. Please wait a few minutes and try again.";
export const AUTH_UNAVAILABLE = "Sign-in is not available right now. Please try again later.";
export const LINK_INVALID = "That link is not valid, has expired or was already used. Ask a Union officer to send a new one.";

export const CODE_WRONG = "That code did not work. Check the newest code in your app and try again.";
export const CODE_SHAPE_ERROR = "Enter the 6-digit code from your authenticator app.";
export const SETUP_EXPIRED = "That QR code is out of date. Reload this page and start again.";
export const TOO_MANY_AUTHENTICATORS = "You already have the most authenticators allowed. Remove one first.";
export const LAST_AUTHENTICATOR = "Your role needs an authenticator, so your only one cannot be removed. Add another first.";

export const ROLE_LABELS: Record<string, string> = {
  MEMBER: "Member",
  TREASURER: "Treasurer",
  SECRETARY: "Secretary",
  CONTENT_MANAGER: "Content Manager",
  EXECUTIVE: "Executive",
  ADMIN: "Administrator",
  SUPER_ADMIN: "Super Administrator",
  ROLE_CONFIRMER: "Role Confirmer",
};
