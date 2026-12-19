// The Union's rule, matching Supabase's setting: at least 12 characters. 72 bytes is the most
// Supabase accepts. No composition rules: length matters, and a long phrase is welcome.
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX_BYTES = 72;

export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return "That password is too long. Use 72 characters or fewer.";
  }
  if (password !== confirm) return "The two passwords do not match.";
  return null;
}
