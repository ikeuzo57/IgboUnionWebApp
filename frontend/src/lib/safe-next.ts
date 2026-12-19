// Where to send someone after signing in. Only a path on this site is accepted, so a crafted
// link such as /login?next=//evil.example can never send a signed-in visitor elsewhere.
export const DEFAULT_AFTER_SIGN_IN = "/account";

export function safeNext(value: string | null | undefined): string {
  if (!value || value.length > 200 || !value.startsWith("/")) return DEFAULT_AFTER_SIGN_IN;
  // "//host" and "/\host" are read by browsers as another site; control characters hide things.
  if (value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  try {
    // The same checks on what the value says once decoded, so %0d%0a, %2f%2f and %5c cannot
    // sneak past them.
    const decoded = decodeURIComponent(value);
    if (decoded.startsWith("//") || decoded.includes("\\") || /[\u0000-\u001f\u007f]/.test(decoded)) {
      return DEFAULT_AFTER_SIGN_IN;
    }
    const parsed = new URL(value, "http://same-site.invalid");
    if (parsed.origin !== "http://same-site.invalid") return DEFAULT_AFTER_SIGN_IN;
    // Signing in must not loop back to the sign-in pages.
    // The one exception: a password reset by someone with an authenticator passes through the
    // code page on its way to choosing the password.
    if (parsed.pathname === "/auth/set-password") return "/auth/set-password";
    if (parsed.pathname === "/login" || parsed.pathname.startsWith("/auth/")) return DEFAULT_AFTER_SIGN_IN;
    return parsed.pathname + parsed.search;
  } catch {
    return DEFAULT_AFTER_SIGN_IN;
  }
}
