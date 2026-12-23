"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AuthBackLink,
  AuthMessage,
  authButtonStyle,
  authHintStyle,
  authInputStyle,
  authLabelStyle,
} from "@/components/auth/AuthCard";
import { createClient } from "@/lib/supabase/client";
import { PASSWORD_HINT, PASSWORD_MIN_LENGTH, validateNewPassword } from "@/lib/passwordPolicy";
import { describeLinkError, describeUpdatePasswordError } from "@/lib/passwordReset";

type Status = "checking" | "ready" | "invalid";

export default function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<Status>("checking");
  const [linkMessage, setLinkMessage] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      // Expired / used link: Supabase sends error_code + error_description (query from the
      // callback, or the URL fragment for older implicit-flow links).
      const hash = new URLSearchParams(typeof window !== "undefined" ? window.location.hash.slice(1) : "");
      const errorCode = searchParams.get("error_code") ?? hash.get("error_code");
      const errorFlag = searchParams.get("error") ?? hash.get("error");
      if (errorFlag || errorCode) {
        setLinkMessage(describeLinkError(errorCode, searchParams.get("error_description") ?? hash.get("error_description")));
        setStatus("invalid");
        return;
      }

      const supabase = createClient();
      if (!supabase) {
        setStatus("invalid");
        return;
      }

      // Older implicit-flow links carry the recovery tokens in the fragment.
      const accessToken = hash.get("access_token");
      const refreshToken = hash.get("refresh_token");
      if (accessToken && refreshToken && hash.get("type") === "recovery") {
        const { error: sessionError } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        window.history.replaceState(null, "", window.location.pathname);
        if (sessionError) {
          if (!cancelled) {
            setLinkMessage(describeLinkError(null, sessionError.message));
            setStatus("invalid");
          }
          return;
        }
      }

      // PKCE links were exchanged by /auth/callback, which left a recovery session in cookies.
      const { data } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!data.user) {
        setLinkMessage("This reset link is no longer valid. Request a new one below.");
        setStatus("invalid");
        return;
      }
      setStatus("ready");
    }

    void check();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);

    const invalid = validateNewPassword(password, confirm);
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
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(describeUpdatePasswordError(updateError));
        return;
      }
      setPassword("");
      setConfirm("");
      // Same as the iOS app: end the recovery session (signs out every device), then sign in again.
      await supabase.auth.signOut().catch(() => {});
      router.replace("/auth?reset=success");
      router.refresh();
    } catch (e) {
      setError(describeUpdatePasswordError(e));
    } finally {
      setBusy(false);
    }
  }

  if (status === "checking") {
    return <AuthMessage>Checking your reset link…</AuthMessage>;
  }

  if (status === "invalid") {
    return (
      <>
        <AuthMessage tone="error">{linkMessage ?? "This reset link is no longer valid. Request a new one below."}</AuthMessage>
        <Link
          href="/forgot-password"
          style={{ ...authButtonStyle(false), display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none", boxSizing: "border-box" }}
        >
          Request a new link
        </Link>
        <AuthBackLink />
      </>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label style={{ display: "grid", gap: 10, marginBottom: 16 }}>
        <span style={authLabelStyle}>New Password</span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH}
          required
          style={authInputStyle}
        />
        <span style={authHintStyle}>{PASSWORD_HINT}</span>
      </label>

      <label style={{ display: "grid", gap: 10, marginBottom: 18 }}>
        <span style={authLabelStyle}>Confirm Password</span>
        <input
          type="password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="new-password"
          required
          style={authInputStyle}
        />
      </label>

      {error ? <AuthMessage tone="error">{error}</AuthMessage> : null}

      <button type="submit" disabled={busy} style={authButtonStyle(busy)}>
        {busy ? "Updating..." : "Update Password"}
      </button>
    </form>
  );
}
