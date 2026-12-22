import Link from "next/link"
import type { ReactNode } from "react"

// Shared layout for the Privacy Policy and Terms: plain, readable text on the
// site's dark background. Server component, no data fetching.

export const LEGAL_CONTACT = "thereelshelf@outlook.com"
export const LEGAL_UPDATED = "22 December 2026"

const SANS = '"Helvetica Now Display","Helvetica Neue",Helvetica,Arial,sans-serif'

export function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "48px 20px 96px", fontFamily: SANS, color: "rgba(255,255,255,0.86)" }}>
      <style>{`
        .legal-body p { margin: 0 0 12px; }
        .legal-body ul { list-style: disc; padding-left: 1.25em; margin: 0 0 12px; }
        .legal-body li { margin: 0 0 8px; }
        .legal-body strong { color: white; font-weight: 600; }
      `}</style>
      <p style={{ fontSize: 12, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.5)", margin: 0 }}>ReelShelf</p>
      <h1 style={{ fontSize: 34, lineHeight: 1.15, color: "white", margin: "8px 0 6px" }}>{title}</h1>
      <p style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", margin: "0 0 24px" }}>Last updated {LEGAL_UPDATED}</p>
      <p style={{ fontSize: 16, lineHeight: 1.65, margin: "0 0 8px" }}>{intro}</p>
      {children}
      <p style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", marginTop: 48 }}>
        <Link href="/privacy" style={{ color: "#4fd1a5" }}>Privacy Policy</Link>
        {" · "}
        <Link href="/terms" style={{ color: "#4fd1a5" }}>Terms of Service</Link>
        {" · "}
        <a href={`mailto:${LEGAL_CONTACT}`} style={{ color: "#4fd1a5" }}>{LEGAL_CONTACT}</a>
      </p>
    </main>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ marginTop: 32 }}>
      <h2 style={{ fontSize: 20, color: "white", margin: "0 0 10px" }}>{title}</h2>
      <div style={{ fontSize: 15, lineHeight: 1.65 }} className="legal-body">{children}</div>
    </section>
  )
}

export function Mail() {
  return <a href={`mailto:${LEGAL_CONTACT}`} style={{ color: "#4fd1a5" }}>{LEGAL_CONTACT}</a>
}
