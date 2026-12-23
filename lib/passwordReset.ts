// Website password reset. Messages match the iOS app (reelshelf-mobile/lib/supabase/passwordReset.ts)
// so both behave the same way.
//
// Flow (PKCE, the default for @supabase/ssr):
//   /forgot-password → resetPasswordForEmail(redirectTo = /auth/callback?next=/reset-password)
//   email link → Supabase verifies → /auth/callback?code=… exchanges the code for a short recovery
//   session (cookies) → /reset-password → updateUser({ password }) → sign out → /auth?reset=success
// Expired or used links arrive at /auth/callback with ?error=…&error_code=otp_expired and are sent
// to /reset-password?error=… which explains and offers a new link.
import { getAuthCallbackUrl } from "./siteUrl";

export const RESET_PATH = "/reset-password";

export const NEUTRAL_SUCCESS_MESSAGE =
  "If an account exists for that email, we've sent a link to reset your password. Check your inbox (and spam folder).";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getPasswordResetRedirectUrl(): string {
  return getAuthCallbackUrl(RESET_PATH);
}

export function validateResetEmail(email: string): string | null {
  return EMAIL_RE.test(email.trim()) ? null : "Enter a valid email address.";
}

type AuthErrorLike = { status?: number; message?: string; code?: string } | null | undefined;

function isNetworkError(e: unknown): boolean {
  return e instanceof TypeError || (e instanceof Error && /network|fetch/i.test(e.message));
}

/** Never reveals whether an email is registered: Supabase's recover endpoint succeeds either way. */
export function describeResetRequestError(error: AuthErrorLike | unknown): string {
  const e = error as AuthErrorLike;
  if (e?.status === 429 || /rate limit/i.test(e?.message ?? "")) {
    return "Too many requests. Please wait a minute before trying again.";
  }
  if (isNetworkError(error)) return "Network error. Check your connection and try again.";
  return "Something went wrong. Please try again.";
}

/** Text for an expired / used / invalid link, from Supabase's error_code and error_description. */
export function describeLinkError(code: string | null, description: string | null): string {
  const text = `${code ?? ""} ${description ?? ""}`;
  if (/expired/i.test(text)) return "This reset link has expired. Request a new one below.";
  if (/already|used/i.test(text)) return "This reset link has already been used. Request a new one below.";
  return "This reset link is no longer valid. Request a new one below.";
}

export function describeUpdatePasswordError(error: AuthErrorLike | unknown): string {
  const e = error as AuthErrorLike;
  const message = e?.message ?? "";
  if (e?.code === "same_password" || /different from the old/i.test(message)) {
    return "Choose a password you haven't used for this account.";
  }
  if (e?.code === "weak_password" || /at least|too short|weak|should be/i.test(message)) {
    return message || "That password is too weak.";
  }
  if (/session|jwt|token|not authenticated/i.test(message)) {
    return "Your reset link has expired. Request a new one.";
  }
  if (isNetworkError(error) || /network|fetch/i.test(message)) {
    return "Network error. Check your connection and try again.";
  }
  return "Could not update your password. Please try again.";
}
