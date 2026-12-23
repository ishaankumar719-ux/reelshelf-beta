"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AuthBackLink,
  AuthMessage,
  authButtonStyle,
  authInputStyle,
  authLabelStyle,
} from "@/components/auth/AuthCard";
import { createClient } from "@/lib/supabase/client";
import {
  NEUTRAL_SUCCESS_MESSAGE,
  describeResetRequestError,
  getPasswordResetRedirectUrl,
  validateResetEmail,
} from "@/lib/passwordReset";

export default function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);

    const invalid = validateResetEmail(email);
    if (invalid) {
      setError(invalid);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setError("Something went wrong. Please try again.");
      return;
    }

    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: getPasswordResetRedirectUrl(),
      });
      if (resetError) {
        setError(describeResetRequestError(resetError));
        return;
      }
      setSent(true);
    } catch (e) {
      setError(describeResetRequestError(e));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <>
        <AuthMessage tone="success">{NEUTRAL_SUCCESS_MESSAGE}</AuthMessage>
        <AuthMessage>Open the link on this device, in this browser. It expires after one hour.</AuthMessage>
        <AuthBackLink />
      </>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label style={{ display: "grid", gap: 10, marginBottom: 18 }}>
        <span style={authLabelStyle}>Email</span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
          style={authInputStyle}
        />
      </label>

      {error ? <AuthMessage tone="error">{error}</AuthMessage> : null}

      <button type="submit" disabled={busy} style={authButtonStyle(busy)}>
        {busy ? "Sending..." : "Send Reset Link"}
      </button>
      <AuthBackLink />
    </form>
  );
}
