import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

// Shared look for the single-card auth pages (forgot / reset password).
// Same card, input and button styling as the sign-in page (app/auth/page.tsx).

export const FONT = '"Helvetica Now Display","Helvetica Neue",Helvetica,Arial,sans-serif';

export const authInputStyle: CSSProperties = {
  height: 50,
  borderRadius: 14,
  border: "1px solid rgba(255,255,255,0.1)",
  background: "rgba(255,255,255,0.03)",
  color: "white",
  padding: "0 14px",
  fontSize: 15,
  outline: "none",
  width: "100%",
  boxSizing: "border-box",
  fontFamily: FONT,
};

export const authLabelStyle: CSSProperties = { color: "#d1d5db", fontSize: 13, fontFamily: FONT };

export const authHintStyle: CSSProperties = { color: "#9ca3af", fontSize: 12, fontFamily: FONT };

export function authButtonStyle(busy: boolean): CSSProperties {
  return {
    minHeight: 46,
    padding: "12px 18px",
    borderRadius: 999,
    background: "white",
    color: "black",
    border: "none",
    cursor: busy ? "progress" : "pointer",
    fontWeight: 600,
    fontFamily: FONT,
    width: "100%",
  };
}

export function AuthMessage({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "error" | "success" }) {
  const color = tone === "error" ? "#fca5a5" : tone === "success" ? "#86efac" : "#d1d5db";
  return (
    <p role={tone === "error" ? "alert" : "status"} style={{ margin: "0 0 18px", color, fontSize: 14, lineHeight: 1.6, fontFamily: FONT }}>
      {children}
    </p>
  );
}

export function AuthBackLink({ href = "/auth", children = "Back to Sign In" }: { href?: string; children?: ReactNode }) {
  return (
    <p style={{ marginTop: 18, textAlign: "center", fontSize: 14, fontFamily: FONT }}>
      <Link href={href} style={{ color: "rgba(255,255,255,0.75)" }}>
        {children}
      </Link>
    </p>
  );
}

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main style={{ padding: "clamp(24px, 6vw, 64px) 16px" }}>
      <section
        style={{
          maxWidth: 460,
          margin: "0 auto",
          borderRadius: 30,
          border: "1px solid rgba(255,255,255,0.08)",
          background: "linear-gradient(180deg, rgba(18,18,18,0.96) 0%, rgba(10,10,10,0.97) 100%)",
          padding: "clamp(22px, 5vw, 32px)",
          boxShadow: "0 24px 80px rgba(0,0,0,0.24)",
        }}
      >
        <p style={{ margin: "0 0 10px", color: "#7f7f7f", fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: FONT }}>
          ReelShelf
        </p>
        <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.05, letterSpacing: "-1px", fontWeight: 600 }}>{title}</h1>
        {subtitle ? (
          <p style={{ margin: "12px 0 22px", color: "#c7c7c7", fontSize: 15, lineHeight: 1.6, fontFamily: FONT }}>{subtitle}</p>
        ) : (
          <div style={{ height: 22 }} />
        )}
        {children}
      </section>
    </main>
  );
}
