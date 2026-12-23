// Single password rule for sign-up and password reset.
// Keep in step with the website (lib/passwordPolicy.ts) and with Supabase Auth's
// "Minimum password length" setting (12).
export const PASSWORD_MIN_LENGTH = 12;
// Supabase hashes with bcrypt, which ignores anything past 72 bytes.
export const PASSWORD_MAX_BYTES = 72;

export const PASSWORD_HINT = `At least ${PASSWORD_MIN_LENGTH} characters.`;

function byteLength(value: string): number {
  let bytes = 0;
  for (const ch of value) {
    const cp = ch.codePointAt(0) ?? 0;
    bytes += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Returns an error message, or null when the password is acceptable. */
export function validateNewPassword(password: string, confirm: string): string | null {
  if (!password) return 'Choose a password.';
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Passwords must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (byteLength(password) > PASSWORD_MAX_BYTES) {
    return 'That password is too long. Use 72 characters or fewer.';
  }
  if (!password.trim()) return 'Passwords can’t be only spaces.';
  if (!confirm) return 'Confirm your password.';
  if (password !== confirm) return 'Passwords don’t match.';
  return null;
}
