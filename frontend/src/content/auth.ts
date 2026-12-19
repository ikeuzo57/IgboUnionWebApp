// Wording for the sign-in pages.
export const LOGIN_FIELD_ERROR = "Enter your email address and password.";
// The same answer whether the address is unknown or the password is wrong, so the form cannot
// be used to find out who has an account.
export const LOGIN_REFUSED = "That email address and password do not match. Please try again.";
export const LOGIN_BUSY = "Too many attempts. Please wait a few minutes and try again.";
export const AUTH_UNAVAILABLE = "Sign-in is not available right now. Please try again later.";
export const LINK_INVALID = "That link is not valid, has expired or was already used. Ask a Union officer to send a new one.";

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
